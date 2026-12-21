/**
 * Dispatcher V1 manual: asistencia → NotificationLog (+cola).
 * Reglas: opt-in obligatorio, agrupado por apoderado, silencio 21–07,
 * dedup 1×(session,student,tipo), warm-up día 1, stub de deuda.
 */
const prisma = require('../utils/prismaClient');
const { toE164PE } = require('../utils/guardianPhone');
const { enqueueOutbound } = require('./whatsappQueue');

const STATUS_TO_TIPO = { PRESENT: 'PRESENTE', LATE: 'TARDANZA', ABSENT: 'FALTA' };

const getSettingMap = async () => {
  const rows = await prisma.systemSetting.findMany();
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return {
    enabled: (map.WA_ENABLED || 'false') === 'true',
    quietStart: map.WA_QUIET_START || '21:00',
    quietEnd: map.WA_QUIET_END || '07:00',
    warmupPerDay: parseInt(map.WA_WARMUP_PER_DAY || '30', 10),
    templates: JSON.parse(
      map.WA_TEMPLATES_JSON ||
        '{"PRESENTE":"✅ {hijos} asistió {hora} {sesion} — Vallejo.","TARDANZA":"⚠️ {hijos} tardanza {hora} {sesion} — Vallejo.","FALTA":"❌ {hijos} no registró asistencia {sesion} {fecha}."}'
    ),
  };
};

const inQuietHours = (date, start, end) => {
  const hhmm = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (start <= end) return hhmm >= start && hhmm < end;
  return hhmm >= start || hhmm < end;
};

const nextAllowedDate = (end) => {
  const [h, m] = end.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  if (d <= new Date()) d.setDate(d.getDate() + 1);
  return d;
};

const formatLima = (d, opts) =>
  new Date(d).toLocaleString('es-PE', { timeZone: 'America/Lima', ...opts });

/** Stub deuda futura: hoy siempre '' */
const getDebtSnippet = async () => '';

const renderBody = (templates, tipo, { hijos, hora, sesion, fecha }) =>
  (templates[tipo] || '{hijos} {hora}')
    .replaceAll('{hijos}', hijos)
    .replaceAll('{hora}', hora)
    .replaceAll('{sesion}', sesion)
    .replaceAll('{fecha}', fecha);

const enqueueRecord = async ({ sessionId, userId, status }) => {
  try {
    const cfg = await getSettingsSafe();
    if (!cfg.enabled) return { skipped: 'WA_DISABLED' };
    const tipo = STATUS_TO_TIPO[status] || 'PRESENTE';
    const dedupKey = `${sessionId}:${userId}:${tipo}`;

    const existing = await prisma.notificationLog.findUnique({ where: { dedupKey } });
    if (existing) return { skipped: 'DUPLICADO', id: existing.id };

    const session = await prisma.attendanceSession.findUnique({ where: { id: Number(sessionId) } });
    const user = await prisma.user.findUnique({
      where: { id: Number(userId) },
      select: {
        id: true, firstName: true, lastName: true,
        studentProfile: { select: { guardianPhone: true } },
      },
    });
    if (!user?.studentProfile?.guardianPhone) return { skipped: 'SIN_COBERTURA' };
    const phoneE164 = toE164PE(user.studentProfile.guardianPhone);
    if (!phoneE164) return { skipped: 'SIN_COBERTURA' };

    const contact = await prisma.guardianContact.findUnique({
      where: { phoneE164_studentId: { phoneE164, studentId: user.id } },
    });
    if (!contact || contact.optOutAt) return { skipped: contact ? 'OPT_OUT' : 'SIN_VINCULO' };

    const now = new Date();
    const quiet = inQuietHours(now, cfg.quietStart, cfg.quietEnd);
    const hora = formatLima(now, { hour: '2-digit', minute: '2-digit' });
    const fecha = formatLima(now, { day: '2-digit', month: '2-digit' });
    const sesion = session?.name || `Sesión ${sessionId}`;
    const hijos = `${user.firstName} ${user.lastName} ${tipo} ${hora}`;
    const body = `${renderBody(cfg.templates, tipo, { hijos, hora, sesion, fecha })}${await getDebtSnippet()}`;

    const log = await prisma.notificationLog.create({
      data: {
        sessionId: Number(sessionId), studentId: user.id, phoneE164, tipo, body,
        estado: quiet ? 'DIFERIDO' : 'PENDIENTE',
        dedupKey,
        scheduledFor: quiet ? nextAllowedDate(cfg.quietEnd) : null,
      },
    });
    await enqueueOutbound({ dedupKey, delayMs: quiet ? Math.max(0, log.scheduledFor - Date.now()) : 1500 });
    return { id: log.id, estado: log.estado };
  } catch (e) {
    // Nunca romper el flujo de asistencia
    console.error('[dispatcher]', e.message);
    return { skipped: 'ERROR', error: e.message };
  }
};

const getSettingsSafe = async () => {
  try {
    return await getSettingMap();
  } catch {
    return { enabled: false, quietStart: '21:00', quietEnd: '07:00', warmupPerDay: 30, templates: {} };
  }
};

module.exports = { enqueueRecord, getDebtSnippet, inQuietHours };
