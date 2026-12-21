CREATE TYPE "EstadoCobro" AS ENUM ('PUNTUAL', 'TOCA_COBRAR');

CREATE TABLE "EstadoCobroAlumno" (
    "id" SERIAL NOT NULL,
    "cycleEnrollmentId" INTEGER NOT NULL,
    "estadoCobro" "EstadoCobro" NOT NULL DEFAULT 'PUNTUAL',
    "fechaProximoPago" TIMESTAMP(3),
    "evaluadoAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EstadoCobroAlumno_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentCollectionJobRun" (
    "id" SERIAL NOT NULL,
    "slot" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "PaymentCollectionJobRun_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EstadoCobroAlumno_cycleEnrollmentId_key"
    ON "EstadoCobroAlumno"("cycleEnrollmentId");
CREATE INDEX "EstadoCobroAlumno_estadoCobro_idx"
    ON "EstadoCobroAlumno"("estadoCobro");
CREATE UNIQUE INDEX "PaymentCollectionJobRun_slot_key"
    ON "PaymentCollectionJobRun"("slot");

ALTER TABLE "EstadoCobroAlumno"
    ADD CONSTRAINT "EstadoCobroAlumno_cycleEnrollmentId_fkey"
    FOREIGN KEY ("cycleEnrollmentId") REFERENCES "CycleEnrollment"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
