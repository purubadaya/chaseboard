CREATE OR REPLACE FUNCTION immutable_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable audit log'; END $$;
DROP TRIGGER IF EXISTS audit_guard ON "AuditLog";
CREATE TRIGGER audit_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON "AuditLog" FOR EACH STATEMENT EXECUTE FUNCTION immutable_audit();
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='firm_identity') THEN ALTER TABLE "Firm" ADD CONSTRAINT firm_identity CHECK (id="firmId"); END IF; END $$;
