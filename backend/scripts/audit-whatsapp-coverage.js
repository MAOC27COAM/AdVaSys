/**
 * Auditoría de cobertura WhatsApp por ciclo.
 * Uso: node scripts/audit-whatsapp-coverage.js [cycleId]
 * No modifica datos, solo reporta.
 */
const prisma = require('../utils/prismaClient');
const { evaluateGuardianCoverage } = require('../utils/guardianPhone');

const run = async () => {
  const cycleId = parseInt(process.argv[2], 10);
  const where = Number.isNaN(cycleId)
    ? {}
    : { cycleId };

  const enrollments = await prisma.cycleEnrollment.findMany({
    where,
    select: {
      cycleId: true,
      user: {
        select: {
          id: true,
          documentId: true,
          firstName: true,
          lastName: true,
          studentProfile: { select: { guardianPhone: true, guardianName: true } },
        },
      },
    },
  });

  const byCycle = new Map();
  for (const e of enrollments) {
    const cov = evaluateGuardianCoverage(e.user.studentProfile?.guardianPhone);
    if (!byCycle.has(e.cycleId)) {
      byCycle.set(e.cycleId, { total: 0, ok: 0, sinNumero: 0, formatoInvalido: 0, ejemplos: [] });
    }
    const acc = byCycle.get(e.cycleId);
    acc.total += 1;
    if (cov.valid) acc.ok += 1;
    else if (cov.reason === 'SIN_NUMERO') acc.sinNumero += 1;
    else acc.formatoInvalido += 1;
    if (!cov.valid && acc.ejemplos.length < 5) {
      acc.ejemplos.push(`${e.user.documentId} (${cov.reason})`);
    }
  }

  for (const [cid, acc] of byCycle.entries()) {
    const pct = acc.total ? Math.round((acc.ok / acc.total) * 100) : 0;
    console.log(`Ciclo ${cid}: total=${acc.total} ok=${acc.ok} (${pct}%) sin_numero=${acc.sinNumero} formato_invalido=${acc.formatoInvalido}`);
    if (acc.ejemplos.length) console.log(`  ejemplos: ${acc.ejemplos.join(', ')}`);
  }
  await prisma.$disconnect();
};

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
