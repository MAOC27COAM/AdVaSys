-- WhatsApp V1 manual: emisores, vínculos apoderado, log notificaciones, settings
CREATE TABLE "WhatsappSender" (
  "id" SERIAL PRIMARY KEY,
  "label" TEXT NOT NULL DEFAULT 'Principal',
  "phoneE164" TEXT NOT NULL UNIQUE,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "warmedUpAt" TIMESTAMP(3),
  "banCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "GuardianContact" (
  "id" SERIAL PRIMARY KEY,
  "phoneE164" TEXT NOT NULL,
  "phoneDigits" TEXT NOT NULL,
  "studentId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "source" TEXT NOT NULL DEFAULT 'MATRICULA',
  "optInAt" TIMESTAMP(3),
  "verifiedManuallyBy" INTEGER,
  "verifiedManuallyAt" TIMESTAMP(3),
  "optOutAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE("phoneE164", "studentId")
);
CREATE INDEX "GuardianContact_phoneE164_idx" ON "GuardianContact"("phoneE164");
CREATE INDEX "GuardianContact_studentId_idx" ON "GuardianContact"("studentId");

CREATE TABLE "NotificationLog" (
  "id" SERIAL PRIMARY KEY,
  "sessionId" INTEGER,
  "studentId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
  "phoneE164" TEXT NOT NULL,
  "tipo" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
  "intentos" INTEGER NOT NULL DEFAULT 0,
  "error" TEXT,
  "dedupKey" TEXT NOT NULL UNIQUE,
  "scheduledFor" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "NotificationLog_estado_scheduledFor_idx" ON "NotificationLog"("estado", "scheduledFor");
CREATE INDEX "NotificationLog_sessionId_idx" ON "NotificationLog"("sessionId");

CREATE TABLE "SystemSetting" (
  "key" TEXT PRIMARY KEY,
  "value" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Seeds base (idempotentes)
INSERT INTO "SystemSetting"("key", "value") VALUES
  ('WA_ENABLED', 'false'),
  ('WA_QUIET_START', '21:00'),
  ('WA_QUIET_END', '07:00'),
  ('WA_RATE_PER_SEC', '8'),
  ('WA_GROUP_BY_GUARDIAN', 'true'),
  ('WA_WARMUP_PER_DAY', '30'),
  ('WA_TEMPLATES_JSON', '{"PRESENTE":"✅ {hijos} asistió {hora} {sesion} — Vallejo. Responda STOP para baja.","TARDANZA":"⚠️ {hijos} tardanza {hora} {sesion} — Vallejo.","FALTA":"❌ {hijos} no registró asistencia {sesion} {fecha}. Regularice en secretaría."}')
ON CONFLICT ("key") DO NOTHING;
