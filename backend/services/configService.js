const prisma = require('../utils/prismaClient');

const DEFAULTS = {
  WA_ENABLED: 'false',
  WA_QUIET_START: '21:00',
  WA_QUIET_END: '07:00',
  WA_RATE_PER_SEC: '8',
  WA_GROUP_BY_GUARDIAN: 'true',
  WA_WARMUP_PER_DAY: '30',
  WA_TEMPLATES_JSON:
    '{"PRESENTE":"✅ {hijos} asistió {hora} {sesion} — Vallejo. Responda STOP para baja.","TARDANZA":"⚠️ {hijos} tardanza {hora} {sesion} — Vallejo.","FALTA":"❌ {hijos} no registró asistencia {sesion} {fecha}. Regularice en secretaría."}',
  ATTENDANCE_DEBT_SOUND_ENABLED: 'true',
  ATTENDANCE_DEBT_SOUND_URL: '',
};

const getSettings = async () => {
  const rows = await prisma.systemSetting.findMany();
  const map = { ...DEFAULTS };
  for (const r of rows) map[r.key] = r.value;
  return map;
};

const getAttendancePreferences = async () => {
  const settings = await getSettings();
  return {
    debtSoundEnabled: settings.ATTENDANCE_DEBT_SOUND_ENABLED !== 'false',
    debtSoundUrl: settings.ATTENDANCE_DEBT_SOUND_URL || '',
  };
};

// Sesión WA para el panel: QR con TTL 60s (secreto, solo admin/kami vía route guard).
const getSession = async () => {
  const settings = await getSettings();
  const qrAt = settings.WA_SESSION_QR_AT ? new Date(settings.WA_SESSION_QR_AT) : null;
  const ageSec = qrAt && !Number.isNaN(qrAt) ? (Date.now() - qrAt.getTime()) / 1000 : null;
  const qrExpired = ageSec === null ? true : ageSec > 60;
  return {
    status: settings.WA_SESSION_STATUS || 'DOWN',
    qr: qrExpired ? '' : settings.WA_SESSION_QR || '',
    qrAgeSec: ageSec === null ? null : Math.round(ageSec),
    qrExpired,
    pairingCode: settings.WA_PAIRING_CODE || '',
    pairingPhone: settings.WA_PAIRING_PHONE || '',
    pairingError: settings.WA_PAIRING_ERROR || '',
    linkPhone: settings.WA_LINK_PHONE || '',
    linkRequested: (settings.WA_LINK_REQUESTED || 'false') === 'true',
    linkedPhone: settings.WA_LINKED_PHONE || '',
    linkWarning: settings.WA_LINK_WARNING || '',
  };
};

// Vinculación encadenada número → QR (QR principal).
// Guarda el emisor como pendiente (active=false, no toca la sesión vigente)
// y pide al worker sesión limpia + QR fresco. La sesión actual sigue intacta
// hasta que el worker procesa la bandera.
const requestLink = async (phoneE164, { label = 'Principal' } = {}) => {
  const { validateGuardianPhonePE } = require('../utils/guardianPhone');
  const digits = validateGuardianPhonePE(phoneE164, { required: true });
  const waDigits = `51${digits}`;
  const e164 = `+${waDigits}`;
  const sender = await prisma.whatsappSender.upsert({
    where: { phoneE164: e164 },
    update: { label: label || 'Principal' },
    create: { label: label || 'Principal', phoneE164: e164, active: false },
  });
  await prisma.$transaction(
    [
      ['WA_LINK_PHONE', waDigits],
      ['WA_LINK_REQUESTED', 'true'],
      ['WA_LINK_PREPARED', 'false'],
      ['WA_LINK_RESETTING', 'false'],
      ['WA_LINK_WARNING', ''],
      ['WA_PAIRING_PHONE', ''],
      ['WA_PAIRING_REQUESTED', 'false'],
      ['WA_PAIRING_CODE', ''],
      ['WA_PAIRING_ERROR', ''],
    ].map(([key, value]) =>
      prisma.systemSetting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      })
    )
  );
  return { phoneE164: e164, senderId: sender.id, requested: true };
};

const cancelLink = async () => {
  await prisma.$transaction(
    [
      ['WA_LINK_REQUESTED', 'false'],
      ['WA_LINK_PHONE', ''],
      ['WA_LINK_PREPARED', 'false'],
      ['WA_LINK_RESETTING', 'false'],
    ].map(([key, value]) =>
      prisma.systemSetting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      })
    )
  );
  return { cancelled: true };
};

const requestPairingCode = async (phoneE164) => {
  const { validateGuardianPhonePE } = require('../utils/guardianPhone');
  const digits = validateGuardianPhonePE(phoneE164, { required: true });
  // Baileys exige E.164 completo sin '+': PE 9 dígitos -> 51 + dígitos
  const waDigits = `51${digits}`;
  const e164 = `+${waDigits}`;
  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: 'WA_PAIRING_PHONE' },
      update: { value: waDigits },
      create: { key: 'WA_PAIRING_PHONE', value: waDigits },
    }),
    prisma.systemSetting.upsert({
      where: { key: 'WA_PAIRING_REQUESTED' },
      update: { value: 'true' },
      create: { key: 'WA_PAIRING_REQUESTED', value: 'true' },
    }),
    prisma.systemSetting.upsert({
      where: { key: 'WA_PAIRING_CODE' },
      update: { value: '' },
      create: { key: 'WA_PAIRING_CODE', value: '' },
    }),
    prisma.systemSetting.upsert({
      where: { key: 'WA_PAIRING_ERROR' },
      update: { value: '' },
      create: { key: 'WA_PAIRING_ERROR', value: '' },
    }),
  ]);
  return { phoneE164: e164, requested: true };
};

const setSettings = async (patch = {}) => {
  const allowed = Object.keys(DEFAULTS);
  const entries = Object.entries(patch).filter(([k]) => allowed.includes(k));
  await prisma.$transaction(
    entries.map(([key, value]) =>
      prisma.systemSetting.upsert({
        where: { key },
        update: { value: String(value) },
        create: { key, value: String(value) },
      })
    )
  );
  return getSettings();
};

const listSenders = () => prisma.whatsappSender.findMany({ orderBy: { id: 'asc' } });

const upsertSender = async ({ id, label, phoneE164, active }) => {
  if (!phoneE164) throw new Error('phoneE164 es obligatorio (+519xxxxxxxx).');
  const data = { label: label || 'Principal', phoneE164, active: Boolean(active) };
  if (active) {
    await prisma.whatsappSender.updateMany({ data: { active: false } });
  }
  if (id) {
    return prisma.whatsappSender.update({ where: { id: Number(id) }, data });
  }
  return prisma.whatsappSender.create({ data });
};

// Borrado simple (activo o no) + limpieza de sesión para el panel.
// Limpia QR/pairing/estado, apaga WA_ENABLED y pide a wa-service
// que vacíe auth_info (WA_AUTH_RESET_REQUESTED).
const deleteSender = async (id, { actorId = null } = {}) => {
  const sender = await prisma.whatsappSender.findUnique({ where: { id: Number(id) } });
  if (!sender) throw new Error('Emisor no encontrado.');
  await prisma.$transaction([
    prisma.whatsappSender.delete({ where: { id: sender.id } }),
    ...[
      ['WA_SESSION_QR', ''],
      ['WA_SESSION_QR_AT', ''],
      ['WA_SESSION_STATUS', 'DOWN'],
      ['WA_PAIRING_CODE', ''],
      ['WA_PAIRING_PHONE', ''],
      ['WA_PAIRING_REQUESTED', 'false'],
      ['WA_LINK_PREPARED', 'false'],
      ['WA_LINK_RESETTING', 'false'],
      ['WA_AUTH_RESET_REQUESTED', 'true'],
      ['WA_ENABLED', 'false'],
    ].map(([key, value]) =>
      prisma.systemSetting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      })
    ),
  ]);
  try {
    await prisma.auditLog.create({
      data: {
        userId: actorId,
        action: 'WHATSAPP_SENDER_DELETE',
        resource: 'WhatsappSender',
        metadata: { id: sender.id, label: sender.label, phoneE164: sender.phoneE164 },
      },
    });
  } catch {
    // Auditoría best-effort: no bloquea el borrado
  }
  return { deleted: true, id: sender.id };
};

const listContacts = ({ q, soloSinCobertura } = {}) =>
  prisma.guardianContact.findMany({
    where: {
      ...(q
        ? { OR: [{ phoneE164: { contains: q } }, { student: { documentId: { contains: q } } }] }
        : {}),
      ...(soloSinCobertura ? { optOutAt: null } : {}),
    },
    include: {
      student: { select: { id: true, documentId: true, firstName: true, lastName: true } },
    },
    orderBy: { updatedAt: 'desc' },
    take: 200,
  });

const setOptOut = (id, optOut) =>
  prisma.guardianContact.update({
    where: { id: Number(id) },
    data: optOut ? { optOutAt: new Date() } : { optOutAt: null, optInAt: new Date() },
  });

const listLogs = ({ estado, take = 100 } = {}) =>
  prisma.notificationLog.findMany({
    where: estado ? { estado } : {},
    orderBy: { createdAt: 'desc' },
    take: Math.min(Number(take) || 100, 500),
    include: { student: { select: { documentId: true, firstName: true, lastName: true } } },
  });

const retryLog = async (id) => {
  const log = await prisma.notificationLog.findUnique({ where: { id: Number(id) } });
  if (!log) throw new Error('Log no encontrado.');
  return prisma.notificationLog.update({
    where: { id: log.id },
    data: { estado: 'PENDIENTE', error: null, scheduledFor: null },
  });
};

module.exports = {
  DEFAULTS,
  getSettings,
  getAttendancePreferences,
  getSession,
  requestPairingCode,
  requestLink,
  cancelLink,
  setSettings,
  listSenders,
  upsertSender,
  deleteSender,
  listContacts,
  setOptOut,
  listLogs,
  retryLog,
};
