const prisma = require('../utils/prismaClient');
const { refreshAllActiveEnrollments } = require('./paymentCollectionService');

const TIME_ZONE = 'America/Lima';
const RUN_TIMES = [3, 13];
const CHECK_INTERVAL_MS = 30_000;
const FAILED_RETRY_DELAY_MS = 5 * 60_000;

const limaParts = (date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

const runSlot = async (slot, now) => {
  let ownsRun = false;
  try {
    await prisma.paymentCollectionJobRun.create({ data: { slot, startedAt: now } });
    ownsRun = true;
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    const retryableBefore = new Date(now.getTime() - FAILED_RETRY_DELAY_MS);
    const claimed = await prisma.paymentCollectionJobRun.updateMany({
      where: {
        slot,
        status: { in: ['FAILED', 'RUNNING'] },
        startedAt: { lt: retryableBefore },
      },
      data: { status: 'RUNNING', startedAt: now, error: null },
    });
    ownsRun = claimed.count === 1;
    if (!ownsRun) {
      const existing = await prisma.paymentCollectionJobRun.findUnique({ where: { slot } });
      return existing?.status === 'COMPLETED' ? 'DONE' : 'RETRY';
    }
  }
  if (!ownsRun) return 'DONE';

  try {
    const result = await refreshAllActiveEnrollments(now);
    await prisma.paymentCollectionJobRun.update({
      where: { slot },
      data: { status: 'COMPLETED', completedAt: new Date(), error: null },
    });
    console.info(`[cobranza] recálculo ${slot}: ${result.processed} matrículas`);
    return 'DONE';
  } catch (error) {
    await prisma.paymentCollectionJobRun.update({
      where: { slot },
      data: { status: 'FAILED', error: String(error?.message || error).slice(0, 1000) },
    }).catch((markError) => console.error('[cobranza] no se pudo registrar el fallo del job:', markError.message));
    console.error(`[cobranza] falló el recálculo ${slot}:`, error);
    return 'RETRY';
  }
};

const tick = async (finishedSlots, retryAtBySlot) => {
  const now = new Date();
  const parts = limaParts(now);
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const currentMinute = Number(parts.hour) * 60 + Number(parts.minute);

  for (const hour of RUN_TIMES) {
    if (currentMinute < hour * 60) continue;
    const slot = `${today}-${String(hour).padStart(2, '0')}:00`;
    if (finishedSlots.has(slot) || (retryAtBySlot.get(slot) || 0) > now.getTime()) continue;
    let result;
    try {
      result = await runSlot(slot, now);
    } catch (error) {
      console.error(`[cobranza] no se pudo iniciar el recálculo ${slot}:`, error);
      result = 'RETRY';
    }
    if (result === 'DONE') finishedSlots.add(slot);
    else retryAtBySlot.set(slot, now.getTime() + FAILED_RETRY_DELAY_MS);
  }
};

const startPaymentCollectionScheduler = () => {
  let running = false;
  const finishedSlots = new Set();
  const retryAtBySlot = new Map();
  const guardedTick = async () => {
    if (running) return;
    running = true;
    try {
      await tick(finishedSlots, retryAtBySlot);
    } catch (error) {
      console.error('[cobranza] error en el scheduler:', error);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(guardedTick, CHECK_INTERVAL_MS);
  timer.unref?.();
  guardedTick();
  console.info('[cobranza] scheduler activo (03:00 y 13:00, America/Lima)');
  return () => clearInterval(timer);
};

module.exports = { startPaymentCollectionScheduler };
