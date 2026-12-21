/**
 * Cola outbound WhatsApp (BullMQ + Redis) — V1 manual.
 * jobId = dedupKey → ON CONFLICT natural, sin duplicados.
 * Si no hay REDIS_URL, opera en modo directo (crea el log en PENDIENTE;
 * wa-service lo toma por polling). Nunca bloquea al llamador.
 */
const prisma = require('../utils/prismaClient');

let QueueCtor = null;
let queue = null;

const getQueue = () => {
  if (queue || process.env.WA_QUEUE_DISABLED === 'true') return queue;
  if (!process.env.REDIS_URL) return null;
  if (!QueueCtor) {
    // eslint-disable-next-line global-require
    const { Queue } = require('bullmq');
    QueueCtor = Queue;
  }
  if (!queue) {
    queue = new QueueCtor('wa-outbound', {
      connection: { url: process.env.REDIS_URL, maxRetriesPerRequest: null },
    });
  }
  return queue;
};

const enqueueOutbound = async ({ dedupKey, delayMs = 0 }) => {
  const q = getQueue();
  if (!q) return { queued: false, mode: 'direct' };
  await q.add('send', { dedupKey }, {
    jobId: dedupKey,
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: 1000,
    removeOnFail: 500,
    delay: delayMs,
  });
  return { queued: true, mode: 'queue' };
};

module.exports = { enqueueOutbound, getQueue };
