import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import pkg from 'pg';
const { Pool } = pkg;

const AUTH_DIR = process.env.WA_AUTH_DIR || './auth_info';
const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const DATABASE_URL = process.env.DATABASE_URL || '';
const JITTER_MIN_MS = 1500;
const JITTER_MAX_MS = 3000;
const OPEN_WATCHDOG_MS = 120000;
const MAX_SEND_ATTEMPTS = 5;
const MAX_PAIRING_ATTEMPTS = 3;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = () => JITTER_MIN_MS + Math.random() * (JITTER_MAX_MS - JITTER_MIN_MS);
// E.164 completo sin '+': PE 9 dígitos -> 51 + dígitos
const toE164Digits = (phoneE164) => {
  const d = String(phoneE164 || '').replace(/\D/g, '');
  if (/^9\d{8}$/.test(d)) return `51${d}`;
  return d;
};
const toJid = (phoneE164) => `${toE164Digits(phoneE164)}@s.whatsapp.net`;

let sock = null;
let connectionState = 'close'; // close | connecting | open
let lastStateChangeAt = Date.now();
let lastMessageAt = Date.now();
let connectPromise = null;
let pendingCredsSave = Promise.resolve();
let expectedRestartGraceUntil = 0;

// Baileys may reject an in-flight pair-device acknowledgement when WhatsApp
// closes the old socket with 515 after pair-success. That 428 is transient;
// keep Node alive only for this narrowly-scoped restart window.
process.on('unhandledRejection', (reason) => {
  const statusCode = reason?.output?.statusCode;
  const isClosedSocket = statusCode === 428 && /Connection Closed/i.test(String(reason?.message || ''));
  if (isClosedSocket && Date.now() <= expectedRestartGraceUntil) {
    console.warn('[wa] Baileys cerró una operación pendiente del socket anterior durante el reinicio 515; se continúa con la sesión nueva.');
    return;
  }

  console.error('[wa] Rechazo no controlado:', reason);
  // Preserve Node's fail-fast behavior for every unexpected rejection.
  setImmediate(() => { throw reason; });
});

const pool = DATABASE_URL ? new Pool({ connectionString: DATABASE_URL }) : null;
if (!pool) {
  console.error('[wa] SIN DATABASE_URL: no se publicará QR/estado al panel ni se enviará. Configúralo y reinicia.');
}

// Sesión publicada en SystemSetting para el panel Configuración (solo admin/kami).
// QR = secreto total: TTL 60s, un solo uso, nunca en backups.
const setSetting = async (key, value) => {
  if (!pool) return;
  await pool.query(
    `INSERT INTO "SystemSetting"("key","value","updatedAt") VALUES ($1,$2,NOW())
     ON CONFLICT ("key") DO UPDATE SET "value"=EXCLUDED."value","updatedAt"=NOW()`,
    [key, String(value ?? '')]
  );
};

const setSessionStatus = (status) => setSetting('WA_SESSION_STATUS', status);
const publishQr = (qr) =>
  Promise.all([
    setSetting('WA_SESSION_QR', qr || ''),
    setSetting('WA_SESSION_QR_AT', qr ? new Date().toISOString() : ''),
    setSessionStatus(qr ? 'AWAITING_QR' : 'DOWN'),
  ]);
const clearQr = () =>
  Promise.all([
    setSetting('WA_SESSION_QR', ''),
    setSetting('WA_SESSION_QR_AT', ''),
    setSetting('WA_PAIRING_CODE', ''),
    setSetting('WA_PAIRING_REQUESTED', 'false'),
    setSetting('WA_PAIRING_ERROR', ''),
  ]);

// PN real del dispositivo vinculado (v7 puede devolver @lid en user.id)
const linkedPhoneDigits = (user) => {
  if (!user) return '';
  const raw = String(user.phoneNumber || user.id || '');
  const beforeAt = raw.split('@')[0].split(':')[0];
  const d = beforeAt.replace(/\D/g, '');
  if (/^51\d{9}$/.test(d)) return d;
  const m = d.match(/51(\d{9})$/);
  if (m) return `51${m[1]}`;
  if (/^9\d{8}$/.test(d)) return `51${d}`;
  return d;
};

// Versión live con fallback: WaWeb (live) -> Baileys (repo) -> fija conocida
const resolveVersion = async () => {
  try {
    const { version } = await fetchLatestWaWebVersion();
    console.log('[wa] Versión WA Web live:', version);
    return version;
  } catch (e) {
    console.error('[wa] fetchLatestWaWebVersion falló:', e.message);
  }
  try {
    const { version } = await fetchLatestBaileysVersion();
    console.log('[wa] Versión Baileys repo:', version);
    return version;
  } catch (e) {
    console.error('[wa] fetchLatestBaileysVersion falló:', e.message);
  }
  console.error('[wa] Usando versión fija de respaldo');
  return [2, 3000, 1044015310];
};

const markLog = async (dedupKey, patch) => {
  if (!pool) return;
  const keys = Object.keys(patch);
  if (!keys.length) return;
  const set = keys.map((k, i) => `"${k}"=$${i + 2}`).join(', ');
  await pool.query(
    `UPDATE "NotificationLog" SET ${set}, "updatedAt"=NOW() WHERE "dedupKey"=$1`,
    [dedupKey, ...keys.map((k) => patch[k])]
  );
};

const sendLog = async (dedupKey) => {
  if (!pool) return { ok: false, error: 'SIN_DB' };
  const { rows } = await pool.query('SELECT * FROM "NotificationLog" WHERE "dedupKey"=$1', [dedupKey]);
  const log = rows[0];
  if (!log) return { ok: false, error: 'LOG_NO_ENCONTRADO' };
  if (!['PENDIENTE', 'DIFERIDO', 'FALLIDO'].includes(log.estado)) return { ok: true, skipped: log.estado };
  if ((log.intentos || 0) >= MAX_SEND_ATTEMPTS) {
    await markLog(dedupKey, { estado: 'MUERTO', error: `Tope de ${MAX_SEND_ATTEMPTS} intentos alcanzado` });
    return { ok: false, error: 'MUERTO' };
  }
  if (connectionState !== 'open' || !sock) return { ok: false, error: 'SESION_CAIDA' };
  try {
    await sleep(jitter());
    await sock.sendMessage(toJid(log.phoneE164), { text: log.body });
    lastMessageAt = Date.now();
    await markLog(dedupKey, { estado: 'ENVIADO', intentos: (log.intentos || 0) + 1, sentAt: new Date(), error: null });
    return { ok: true };
  } catch (e) {
    const intentos = (log.intentos || 0) + 1;
    await markLog(dedupKey, {
      estado: intentos >= MAX_SEND_ATTEMPTS ? 'MUERTO' : 'FALLIDO',
      intentos,
      error: String(e?.message || e).slice(0, 500),
    });
    return { ok: false, error: String(e?.message || e) };
  }
};

// Conexión serializada: nunca dos sockets a la vez
const connect = () => {
  if (connectPromise) return connectPromise;
  connectPromise = doConnect(0).finally(() => {
    connectPromise = null;
  });
  return connectPromise;
};

const doConnect = async (attempt = 0) => {
  try {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const version = await resolveVersion();
    connectionState = 'connecting';
    lastStateChangeAt = Date.now();
    const currentSock = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: false,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
      keepAliveIntervalMs: 20000,
      retryRequestDelayMs: 1000,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      fireInitQueries: true,
    });
    sock = currentSock;
    currentSock.ev.on('creds.update', () => {
      pendingCredsSave = pendingCredsSave
        .catch(() => {})
        .then(() => saveCreds());
      pendingCredsSave.catch((e) => console.error('[wa] No se pudieron guardar credenciales:', e.message));
    });
    currentSock.ev.on('connection.update', async (u) => {
      // Ignore late events from a socket that was deliberately replaced.
      if (sock !== currentSock) return;
      const { connection, lastDisconnect, qr } = u;
      if (qr) {
        connectionState = 'connecting';
        lastStateChangeAt = Date.now();
        console.log('[wa] Escanea el QR para vincular el número desechable (también visible en panel Configuración):');
        qrcode.generate(qr, { small: true });
        await publishQr(qr).catch((e) => console.error('[wa] publishQr:', e.message));
      }
      if (connection === 'open') {
        connectionState = 'open';
        lastStateChangeAt = Date.now();
        lastMessageAt = Date.now();
        console.log('[wa] Sesión abierta');
        await clearQr().catch(() => {});
        await setSessionStatus('OPEN').catch(() => {});
        // Validación cruzada de vinculación encadenada número → QR
        try {
          const linked = linkedPhoneDigits(currentSock.user);
          if (linked) {
            await setSetting('WA_LINKED_PHONE', linked).catch(() => {});
            const { rows } = pool
              ? await pool.query(`SELECT "key","value" FROM "SystemSetting" WHERE "key" IN ('WA_LINK_PHONE','WA_LINK_REQUESTED','WA_LINK_PREPARED','WA_LINK_RESETTING')`)
              : { rows: [] };
            const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
            if (
              map.WA_LINK_PHONE
              && map.WA_LINK_RESETTING !== 'true'
              && (map.WA_LINK_REQUESTED === 'true' || map.WA_LINK_PREPARED === 'true')
            ) {
              if (map.WA_LINK_PHONE === linked) {
                if (pool) {
                  await pool.query(`UPDATE "WhatsappSender" SET "active"=false`);
                  await pool.query(
                    `UPDATE "WhatsappSender" SET "active"=true, "updatedAt"=NOW() WHERE "phoneE164"=$1`,
                    [`+${linked}`]
                  );
                }
                await setSetting('WA_LINK_WARNING', '').catch(() => {});
                console.log(`[wa] Vinculación OK: ${linked} activado como emisor`);
              } else {
                await setSetting(
                  'WA_LINK_WARNING',
                  `Vinculaste ${linked} pero pediste ${map.WA_LINK_PHONE}. Revisa el número.`
                ).catch(() => {});
                console.error('[wa] Vinculación difiere del número solicitado');
              }
              await Promise.all([
                setSetting('WA_LINK_REQUESTED', 'false'),
                setSetting('WA_LINK_PHONE', ''),
                setSetting('WA_LINK_PREPARED', 'false'),
                setSetting('WA_LINK_RESETTING', 'false'),
              ]).catch(() => {});
            }
          }
        } catch (e) {
          console.error('[wa] validación cruzada:', e.message);
        }
      }
      if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        if (statusCode === 515) expectedRestartGraceUntil = Date.now() + 15000;
        console.log(`[wa] Conexión cerrada: ${statusCode}`);
        const dead = currentSock;
        sock = null;
        connectionState = 'close';
        lastStateChangeAt = Date.now();
        await setSessionStatus('DOWN').catch(() => {});
        try { dead?.ws?.close(); } catch { /* noop */ }
        // 515 = restart: reconexión inmediata, NUNCA borrar auth
        if (statusCode === 515) {
          console.log('[wa] Restart 515: esperando persistencia de credenciales y reconectando…');
          await pendingCredsSave.catch((e) => console.error('[wa] persistencia antes del restart:', e.message));
          await sleep(2000);
          return connect();
        }
        // Sesión muerta: 401 loggedOut, 411 multidevice mismatch, 500 badSession
        if ([401, 411, 500].includes(statusCode)) {
          console.error('[wa] Sesión inválida: re-vincular vía panel (QR/pairing). Backoff 60s.');
          await sleep(60000);
          return connect();
        }
        await sleep(Math.min(1000 * 2 ** Math.min(attempt, 6), 30000));
        return connect();
      }
    });
  } catch (e) {
    console.error('[wa] connect falló:', e.message);
    connectionState = 'close';
    sock = null;
    await sleep(10000);
    return connect();
  }
};

// Watchdog: conectado-pero-nunca-open (cuelgue tras 515/408 sin close)
const watchOpenTimeout = () => {
  setInterval(async () => {
    if (connectionState === 'open' || !sock) return;
    if (Date.now() - lastStateChangeAt < OPEN_WATCHDOG_MS) return;
    console.error('[wa] Watchdog: 120s sin open. Cerrando socket y reconectando…');
    try { sock?.ws?.close(); } catch { /* noop */ }
    sock = null;
    connectionState = 'close';
    lastStateChangeAt = Date.now();
    await setSessionStatus('DOWN').catch(() => {});
    connect();
  }, 30000);
};

const startWorker = () => {
  const connection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
  const worker = new Worker(
    'wa-outbound',
    async (job) => sendLog(job.data?.dedupKey),
    { connection, limiter: { max: 8, duration: 1000 } }
  );
  worker.on('failed', (job, err) => console.error(`[wa] job ${job?.id} falló: ${err?.message}`));
  console.log('[wa] Worker BullMQ listo (8 msg/s + jitter)');
};

// Fallback: polling PENDIENTE/DIFERIDO vencido cada 30s (si Redis cae o modo directo)
const startPolling = () => {
  if (!pool) return;
  setInterval(async () => {
    try {
      const { rows } = await pool.query(
        `SELECT "dedupKey" FROM "NotificationLog"
         WHERE ("estado" IN ('PENDIENTE','FALLIDO') AND "intentos" < $1)
            OR ("estado"='DIFERIDO' AND "scheduledFor" <= NOW())
         ORDER BY "createdAt" ASC LIMIT 10`,
        [MAX_SEND_ATTEMPTS]
      );
      for (const r of rows) {
        // eslint-disable-next-line no-await-in-loop
        await sendLog(r.dedupKey);
      }
    } catch (e) {
      console.error('[wa] polling:', e.message);
    }
  }, 30000);
};

// Vinculación encadenada número → QR (flujo principal del panel).
// El backend setea WA_LINK_PHONE + WA_LINK_REQUESTED=true al confirmar.
// Recién AQUÍ cae la sesión anterior: cierre + auth limpia + reconnect → QR fresco.
const watchLinkRequests = () => {
  if (!pool) return;
  let linkRequestInProgress = false;
  setInterval(async () => {
    try {
      const { rows } = await pool.query(`SELECT "key","value" FROM "SystemSetting" WHERE "key" IN ('WA_LINK_REQUESTED','WA_LINK_PHONE','WA_LINK_PREPARED','WA_LINK_RESETTING')`);
      const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      if (map.WA_LINK_REQUESTED !== 'true' || !map.WA_LINK_PHONE) {
        linkRequestInProgress = false;
        return;
      }
      // Durable marker: after a process restart, never wipe a successful QR
      // pairing while waiting for the post-515 socket to open.
      if (map.WA_LINK_PREPARED === 'true') {
        linkRequestInProgress = true;
        return;
      }
      // Keep the request pending until the linked socket reaches OPEN, but only
      // reset auth and reconnect once. Repeating this every poll prevents QR pairing.
      if (linkRequestInProgress) return;
      linkRequestInProgress = true;

      // Recovery for a worker restart between pair-success (creds saved) and
      // connection:open (link flags not yet cleared).
      if (map.WA_LINK_RESETTING !== 'true') {
        const { state } = await useMultiFileAuthState(AUTH_DIR);
        const savedPhone = linkedPhoneDigits(state.creds?.me);
        if (state.creds?.registered && savedPhone === map.WA_LINK_PHONE) {
          await Promise.all([
            setSetting('WA_LINK_PREPARED', 'true'),
            setSetting('WA_LINK_RESETTING', 'false'),
          ]);
          console.log(`[wa] Recuperada sesión vinculada +${savedPhone}; se conservan las credenciales guardadas.`);
          return;
        }
        await setSetting('WA_LINK_RESETTING', 'true');
      }

      console.log(`[wa] Vinculación solicitada para ${map.WA_LINK_PHONE}: reiniciando sesión limpia…`);
      try { sock?.ws?.close(); } catch { /* noop */ }
      sock = null;
      connectionState = 'close';
      lastStateChangeAt = Date.now();
      try {
        const entries = await fs.readdir(AUTH_DIR);
        await Promise.all(entries.map((e) => fs.rm(path.join(AUTH_DIR, e), { recursive: true, force: true })));
      } catch (e) {
        console.error('[wa] No se pudo vaciar auth_info:', e.message);
      }
      await Promise.all([
        setSetting('WA_LINK_WARNING', ''),
        setSetting('WA_LINKED_PHONE', ''),
        setSetting('WA_PAIRING_CODE', ''),
        setSetting('WA_PAIRING_REQUESTED', 'false'),
        setSetting('WA_PAIRING_ERROR', ''),
        setSetting('WA_LINK_PREPARED', 'true'),
        setSetting('WA_LINK_RESETTING', 'false'),
        setSessionStatus('DOWN'),
      ]).catch(() => {});
      // WA_LINK_REQUESTED se baja al completarse el open (validación cruzada)
      connect();
    } catch (e) {
      linkRequestInProgress = false;
      console.error('[wa] link:', e.message);
    }
  }, 5000);
};

// Pairing-code: el panel pide código para un N° (más cómodo que QR remoto).
// Flujo: backend setea WA_PAIRING_PHONE (E.164 sin +, ej 519xxxxxxxx) +
// WA_PAIRING_REQUESTED=true → aquí se solicita y se publica en WA_PAIRING_CODE.
let pairingAttempts = 0;
const watchPairingRequests = () => {
  if (!pool) return;
  setInterval(async () => {
    try {
      const { rows } = await pool.query(`SELECT "key","value" FROM "SystemSetting" WHERE "key" IN ('WA_PAIRING_REQUESTED','WA_PAIRING_PHONE')`);
      const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
      if (map.WA_PAIRING_REQUESTED !== 'true' || !map.WA_PAIRING_PHONE) return;
      if (!sock || connectionState === 'open' || sock?.authState?.creds?.registered) {
        if (sock?.authState?.creds?.registered) await setSetting('WA_PAIRING_REQUESTED', 'false');
        return; // espera socket listo y no registrado (reintenta en 5s)
      }
      const phoneDigits = toE164Digits(map.WA_PAIRING_PHONE);
      if (!phoneDigits) {
        await setSetting('WA_PAIRING_ERROR', 'Número inválido. Usa 9 dígitos PE.');
        await setSetting('WA_PAIRING_REQUESTED', 'false');
        return;
      }
      console.log(`[wa] Solicitando pairing-code para ${phoneDigits}...`);
      const code = await sock.requestPairingCode(phoneDigits);
      pairingAttempts = 0;
      await Promise.all([
        setSetting('WA_PAIRING_CODE', code || ''),
        setSetting('WA_PAIRING_REQUESTED', 'false'),
        setSetting('WA_PAIRING_ERROR', ''),
        setSetting('WA_SESSION_STATUS', 'AWAITING_PAIRING'),
      ]);
      console.log(`[wa] Pairing-code: ${code} (ingrésalo en WhatsApp > Dispositivos vinculados)`);
    } catch (e) {
      pairingAttempts += 1;
      console.error(`[wa] pairing (intento ${pairingAttempts}):`, e.message);
      if (pairingAttempts >= MAX_PAIRING_ATTEMPTS) {
        pairingAttempts = 0;
        await Promise.all([
          setSetting('WA_PAIRING_REQUESTED', 'false'),
          setSetting('WA_PAIRING_ERROR', String(e?.message || e).slice(0, 300)),
        ]).catch(() => {});
      }
    }
  }, 5000);
};

// Reset de sesión: el panel pide vaciar auth_info al borrar un emisor.
// Flujo: backend setea WA_AUTH_RESET_REQUESTED=true → aquí se cierra socket,
// se vacía AUTH_DIR, se baja la bandera y se reconecta limpio (AWAITING_QR).
const watchAuthReset = () => {
  if (!pool) return;
  setInterval(async () => {
    try {
      const { rows } = await pool.query(`SELECT "value" FROM "SystemSetting" WHERE "key"='WA_AUTH_RESET_REQUESTED'`);
      if (rows[0]?.value !== 'true') return;
      console.log('[wa] Reset de sesión solicitado: vaciando auth_info...');
      try { sock?.ws?.close(); } catch { /* noop */ }
      sock = null;
      connectionState = 'close';
      try {
        const entries = await fs.readdir(AUTH_DIR);
        await Promise.all(entries.map((e) => fs.rm(path.join(AUTH_DIR, e), { recursive: true, force: true })));
      } catch (e) {
        console.error('[wa] No se pudo vaciar auth_info:', e.message);
      }
      await Promise.all([
        setSetting('WA_AUTH_RESET_REQUESTED', 'false'),
        setSessionStatus('DOWN'),
      ]).catch(() => {});
      console.log('[wa] auth_info vaciado. Reconectando para vincular el siguiente número...');
      connect();
    } catch (e) {
      console.error('[wa] auth-reset:', e.message);
    }
  }, 5000);
};

const health = () => {
  setInterval(() => {
    const idleMin = Math.round((Date.now() - lastMessageAt) / 60000);
    console.log(`[wa] health state=${connectionState} idleMin=${idleMin}`);
  }, 60000);
};

await connect();
startWorker();
startPolling();
watchOpenTimeout();
watchLinkRequests();
watchPairingRequests();
watchAuthReset();
health();
