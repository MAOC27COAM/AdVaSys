DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "AttendanceRecord"
    WHERE "sessionId" IS NOT NULL
    GROUP BY "userId", "sessionId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate attendance records exist for a student/session pair. Review and reconcile them before applying this migration.';
  END IF;
END $$;

CREATE UNIQUE INDEX "AttendanceRecord_userId_sessionId_key"
ON "AttendanceRecord"("userId", "sessionId");
