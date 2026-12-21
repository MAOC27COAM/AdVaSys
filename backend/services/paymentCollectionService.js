const prisma = require('../utils/prismaClient');

const LIMA_TIME_ZONE = 'America/Lima';
const PAYMENT_TYPES = new Set(['INITIAL_PAYMENT', 'REGULAR_PAYMENT']);

const dateKeyInLima = (date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: LIMA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};

// Installment dates are entered by the date input as YYYY-MM-DD and persisted
// as DateTime. Use their UTC calendar date to preserve that intended day.
const installmentDateKey = (date) => new Date(date).toISOString().slice(0, 10);

const evaluateAgreement = (enrollment, now = new Date()) => {
  const agreement = enrollment.paymentAgreement;
  if (!agreement || Number(agreement.currentPendingAmount) <= 0) {
    return { estadoCobro: 'PUNTUAL', fechaProximoPago: null };
  }

  const todayKey = dateKeyInLima(now);
  const installments = agreement.installments || [];
  const datedInstallments = installments
    .map((installment) => ({
      ...installment,
      dateKey: installmentDateKey(installment.dueDate),
    }))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const futureInstallments = datedInstallments.filter(({ dateKey }) => dateKey > todayKey);
  const pastOrCurrentInstallments = datedInstallments.filter(({ dateKey }) => dateKey <= todayKey);
  const latestPastDue = pastOrCurrentInstallments.at(-1) || null;
  const lastPayment = (agreement.transactions || [])
    .filter((transaction) => PAYMENT_TYPES.has(transaction.paymentType))
    .sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt))[0] || null;
  const lastPaymentKey = lastPayment ? dateKeyInLima(lastPayment.paidAt) : null;

  let tocaCobrar;
  if (latestPastDue) {
    // This follows the agreed date-based rule. Transactions are not allocated
    // to installments, so partial-payment cases remain an approximation.
    tocaCobrar = !lastPaymentKey || latestPastDue.dateKey > lastPaymentKey;
    if (!tocaCobrar && futureInstallments.length === 0) tocaCobrar = true;
  } else if (futureInstallments.length > 0) {
    tocaCobrar = false;
  } else {
    // Agreements without installment dates fall back to enrollment date.
    // With no future due date, a positive balance is considered collectible.
    const enrollmentKey = dateKeyInLima(enrollment.enrollmentDate);
    tocaCobrar = !lastPaymentKey || enrollmentKey > lastPaymentKey || futureInstallments.length === 0;
  }

  return {
    estadoCobro: tocaCobrar ? 'TOCA_COBRAR' : 'PUNTUAL',
    fechaProximoPago: futureInstallments.length
      ? new Date(futureInstallments[0].dueDate)
      : null,
  };
};

const enrollmentWithPaymentData = (db, cycleEnrollmentId) => db.cycleEnrollment.findUnique({
  where: { id: Number(cycleEnrollmentId) },
  select: {
    id: true,
    enrollmentDate: true,
    paymentAgreement: {
      select: {
        currentPendingAmount: true,
        installments: { select: { dueDate: true }, orderBy: { dueDate: 'asc' } },
        transactions: {
          select: { paymentType: true, paidAt: true },
          orderBy: { paidAt: 'desc' },
          where: { paymentType: { in: ['INITIAL_PAYMENT', 'REGULAR_PAYMENT'] } },
          take: 1,
        },
      },
    },
  },
});

const persistStatus = (db, cycleEnrollmentId, status, now) => db.estadoCobroAlumno.upsert({
  where: { cycleEnrollmentId: Number(cycleEnrollmentId) },
  create: {
    cycleEnrollmentId: Number(cycleEnrollmentId),
    ...status,
    evaluadoAt: now,
  },
  update: {
    ...status,
    evaluadoAt: now,
  },
});

const refreshEnrollmentStatus = async (db, cycleEnrollmentId, now = new Date()) => {
  const enrollment = await enrollmentWithPaymentData(db, cycleEnrollmentId);
  if (!enrollment) return null;
  const status = evaluateAgreement(enrollment, now);
  return persistStatus(db, enrollment.id, status, now);
};

const refreshAllActiveEnrollments = async (now = new Date()) => {
  const enrollments = await prisma.cycleEnrollment.findMany({
    where: {
      user: { status: 'ACTIVE', role: { name: 'student' } },
      paymentAgreement: { isNot: null },
    },
    select: {
      id: true,
      enrollmentDate: true,
      paymentAgreement: {
        select: {
          currentPendingAmount: true,
          installments: { select: { dueDate: true }, orderBy: { dueDate: 'asc' } },
          transactions: {
            select: { paymentType: true, paidAt: true },
            orderBy: { paidAt: 'desc' },
            where: { paymentType: { in: ['INITIAL_PAYMENT', 'REGULAR_PAYMENT'] } },
            take: 1,
          },
        },
      },
    },
  });

  const operations = enrollments.map((enrollment) => {
    const status = evaluateAgreement(enrollment, now);
    return prisma.estadoCobroAlumno.upsert({
      where: { cycleEnrollmentId: enrollment.id },
      create: { cycleEnrollmentId: enrollment.id, ...status, evaluadoAt: now },
      update: { ...status, evaluadoAt: now },
    });
  });

  const batchSize = 100;
  for (let start = 0; start < operations.length; start += batchSize) {
    await prisma.$transaction(operations.slice(start, start + batchSize));
  }

  return { processed: enrollments.length };
};

module.exports = {
  evaluateAgreement,
  refreshEnrollmentStatus,
  refreshAllActiveEnrollments,
};
