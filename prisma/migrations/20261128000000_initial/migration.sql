CREATE TABLE "Firm" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "settings" JSONB NOT NULL DEFAULT '{}',
  CONSTRAINT "Firm_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "User" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "email" TEXT NOT NULL,
  "password" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "Invite" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "email" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "expires" TIMESTAMP(3) NOT NULL,
  "used" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "Invite_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "Client" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "name" TEXT NOT NULL,
  "gstin" TEXT NOT NULL,
  "pan" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "language" TEXT NOT NULL DEFAULT 'en',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "optOut" BOOLEAN NOT NULL DEFAULT false,
  "lastInbound" TIMESTAMP(3),
  "mapping" JSONB NOT NULL DEFAULT '{}',
  CONSTRAINT "Client_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "ChecklistTemplate" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "kind" TEXT NOT NULL,
  CONSTRAINT "ChecklistTemplate_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "ChecklistItem" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "templateId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "docType" TEXT NOT NULL,
  CONSTRAINT "ChecklistItem_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "Cycle" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "clientId" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "period" TEXT NOT NULL,
  "due" TIMESTAMP(3) NOT NULL,
  "snooze" TIMESTAMP(3),
  CONSTRAINT "Cycle_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "CycleItem" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cycleId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "docType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  CONSTRAINT "CycleItem_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "Message" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "clientId" TEXT NOT NULL,
  "cycleId" TEXT,
  "intent" TEXT,
  "direction" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "template" TEXT,
  "status" TEXT NOT NULL,
  "waId" TEXT,
  "key" TEXT NOT NULL,
  "approvedBy" TEXT,
  "sentAt" TIMESTAMP(3),
  CONSTRAINT "Message_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "Document" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "clientId" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "itemId" TEXT,
  "objectKey" TEXT NOT NULL,
  "mime" TEXT NOT NULL,
  "docType" TEXT NOT NULL DEFAULT 'UNKNOWN',
  "status" TEXT NOT NULL DEFAULT 'PROCESSING',
  CONSTRAINT "Document_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "Extraction" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "documentId" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "flags" JSONB NOT NULL,
  "confidence" DOUBLE PRECISION NOT NULL,
  "reviewer" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  CONSTRAINT "Extraction_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "ReconciliationRun" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "clientId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "progress" INTEGER NOT NULL DEFAULT 0,
  "inputKey" TEXT NOT NULL,
  "summary" JSONB NOT NULL DEFAULT '{}',
  CONSTRAINT "ReconciliationRun_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "ReconciliationRow" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "runId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "draft" TEXT,
  "messageId" TEXT,
  CONSTRAINT "ReconciliationRow_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "ReminderRule" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "days" INTEGER NOT NULL,
  "body" TEXT NOT NULL,
  "hindi" TEXT NOT NULL,
  CONSTRAINT "ReminderRule_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actor" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("firmId","id")
);

CREATE TABLE "UsageMeter" (
  "id" TEXT NOT NULL,
  "firmId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "period" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  CONSTRAINT "UsageMeter_pkey" PRIMARY KEY ("firmId","id")
);

CREATE UNIQUE INDEX "Firm_slug_key" ON "Firm" ("slug");
CREATE UNIQUE INDEX "Firm_firmId_id_key" ON "Firm" ("firmId","id");
CREATE UNIQUE INDEX "User_firmId_email_key" ON "User" ("firmId","email");
CREATE UNIQUE INDEX "Invite_firmId_token_key" ON "Invite" ("firmId","token");
CREATE UNIQUE INDEX "Client_firmId_phone_key" ON "Client" ("firmId","phone");
CREATE UNIQUE INDEX "Client_firmId_gstin_key" ON "Client" ("firmId","gstin");
CREATE UNIQUE INDEX "ChecklistTemplate_firmId_kind_key" ON "ChecklistTemplate" ("firmId","kind");
CREATE UNIQUE INDEX "Cycle_firmId_clientId_kind_period_key" ON "Cycle" ("firmId","clientId","kind","period");
CREATE INDEX "Cycle_firmId_due_idx" ON "Cycle" ("firmId","due");
CREATE UNIQUE INDEX "Message_firmId_key_key" ON "Message" ("firmId","key");
CREATE UNIQUE INDEX "Message_firmId_waId_key" ON "Message" ("firmId","waId");
CREATE INDEX "Message_firmId_clientId_createdAt_idx" ON "Message" ("firmId","clientId","createdAt");
CREATE UNIQUE INDEX "Document_firmId_messageId_key" ON "Document" ("firmId","messageId");
CREATE UNIQUE INDEX "Extraction_firmId_documentId_key" ON "Extraction" ("firmId","documentId");
CREATE INDEX "ReconciliationRow_firmId_runId_category_idx" ON "ReconciliationRow" ("firmId","runId","category");
CREATE UNIQUE INDEX "ReminderRule_firmId_days_key" ON "ReminderRule" ("firmId","days");
CREATE INDEX "AuditLog_firmId_createdAt_idx" ON "AuditLog" ("firmId","createdAt");
CREATE UNIQUE INDEX "UsageMeter_firmId_period_clientId_key" ON "UsageMeter" ("firmId","period","clientId");
ALTER TABLE "User" ADD CONSTRAINT "User_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Client" ADD CONSTRAINT "Client_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChecklistTemplate" ADD CONSTRAINT "ChecklistTemplate_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ChecklistItem" ADD CONSTRAINT "ChecklistItem_firmId_templateId_fkey" FOREIGN KEY ("firmId","templateId") REFERENCES "ChecklistTemplate" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Cycle" ADD CONSTRAINT "Cycle_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Cycle" ADD CONSTRAINT "Cycle_firmId_clientId_fkey" FOREIGN KEY ("firmId","clientId") REFERENCES "Client" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Cycle" ADD CONSTRAINT "Cycle_firmId_staffId_fkey" FOREIGN KEY ("firmId","staffId") REFERENCES "User" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "CycleItem" ADD CONSTRAINT "CycleItem_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CycleItem" ADD CONSTRAINT "CycleItem_firmId_cycleId_fkey" FOREIGN KEY ("firmId","cycleId") REFERENCES "Cycle" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Message" ADD CONSTRAINT "Message_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Message" ADD CONSTRAINT "Message_firmId_clientId_fkey" FOREIGN KEY ("firmId","clientId") REFERENCES "Client" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Message" ADD CONSTRAINT "Message_firmId_cycleId_fkey" FOREIGN KEY ("firmId","cycleId") REFERENCES "Cycle" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Document" ADD CONSTRAINT "Document_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Document" ADD CONSTRAINT "Document_firmId_clientId_fkey" FOREIGN KEY ("firmId","clientId") REFERENCES "Client" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Document" ADD CONSTRAINT "Document_firmId_messageId_fkey" FOREIGN KEY ("firmId","messageId") REFERENCES "Message" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Document" ADD CONSTRAINT "Document_firmId_itemId_fkey" FOREIGN KEY ("firmId","itemId") REFERENCES "CycleItem" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "Extraction" ADD CONSTRAINT "Extraction_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Extraction" ADD CONSTRAINT "Extraction_firmId_documentId_fkey" FOREIGN KEY ("firmId","documentId") REFERENCES "Document" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "ReconciliationRun" ADD CONSTRAINT "ReconciliationRun_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReconciliationRun" ADD CONSTRAINT "ReconciliationRun_firmId_clientId_fkey" FOREIGN KEY ("firmId","clientId") REFERENCES "Client" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "ReconciliationRow" ADD CONSTRAINT "ReconciliationRow_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ReconciliationRow" ADD CONSTRAINT "ReconciliationRow_firmId_runId_fkey" FOREIGN KEY ("firmId","runId") REFERENCES "ReconciliationRun" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE "ReminderRule" ADD CONSTRAINT "ReminderRule_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UsageMeter" ADD CONSTRAINT "UsageMeter_firmId_fkey" FOREIGN KEY ("firmId") REFERENCES "Firm" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "UsageMeter" ADD CONSTRAINT "UsageMeter_firmId_clientId_fkey" FOREIGN KEY ("firmId","clientId") REFERENCES "Client" ("firmId","id") ON DELETE NO ACTION ON UPDATE NO ACTION;
CREATE OR REPLACE FUNCTION immutable_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable audit log'; END $$;
DROP TRIGGER IF EXISTS audit_guard ON "AuditLog";
CREATE TRIGGER audit_guard BEFORE UPDATE OR DELETE OR TRUNCATE ON "AuditLog" FOR EACH STATEMENT EXECUTE FUNCTION immutable_audit();
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='firm_identity') THEN ALTER TABLE "Firm" ADD CONSTRAINT firm_identity CHECK (id="firmId"); END IF; END $$;
ALTER TABLE "User" ADD CONSTRAINT user_role CHECK (role IN ('OWNER','STAFF'));
ALTER TABLE "Client" ADD CONSTRAINT client_language CHECK (language IN ('en','hi'));
ALTER TABLE "Cycle" ADD CONSTRAINT compliance_kind CHECK (kind IN ('GSTR-1','GSTR-3B','TDS'));
ALTER TABLE "CycleItem" ADD CONSTRAINT item_status CHECK (status IN ('PENDING','REQUESTED','RECEIVED','REVIEWED','REJECTED'));
ALTER TABLE "Message" ADD CONSTRAINT message_direction CHECK (direction IN ('IN','OUT'));
ALTER TABLE "ReconciliationRow" ADD CONSTRAINT row_category CHECK (category IN ('MATCHED','AMOUNT_MISMATCH','TAX_HEAD_MISMATCH','MISSING_IN_BOOKS','MISSING_IN_2B','POSSIBLE_DUPLICATE','DATE_MISMATCH'));
ALTER TABLE "Extraction" ADD CONSTRAINT extraction_confidence CHECK (confidence BETWEEN 0 AND 1);
CREATE INDEX "Document_firmId_status_idx" ON "Document" ("firmId",status);
CREATE INDEX "Message_firmId_status_idx" ON "Message" ("firmId",status);
CREATE INDEX "CycleItem_firmId_cycleId_idx" ON "CycleItem" ("firmId","cycleId");
