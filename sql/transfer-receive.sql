-- ওয়্যারহাউস ট্রান্সফার: পাঠানো → পথে আছে → গৃহীত (বা বাতিল)
-- transfer-pro.sql চালানোর পরে Neon SQL Editor-এ একবার চালান

ALTER TABLE "transfers" ADD COLUMN IF NOT EXISTS "status" varchar(12) DEFAULT 'received' NOT NULL;   -- pending | received | cancelled
ALTER TABLE "transfers" ADD COLUMN IF NOT EXISTS "received_date" date;
ALTER TABLE "transfers" ADD COLUMN IF NOT EXISTS "received_at" timestamp with time zone;
ALTER TABLE "transfers" ADD COLUMN IF NOT EXISTS "received_by" integer;
ALTER TABLE "transfers" ADD COLUMN IF NOT EXISTS "receive_note" text;
DO $$ BEGIN
  ALTER TABLE "transfers" ADD CONSTRAINT "transfers_received_by_users_id_fk" FOREIGN KEY ("received_by") REFERENCES "users"("id") ON DELETE set null;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "transfers_status_idx" ON "transfers" ("status");

ALTER TABLE "transfer_lines" ADD COLUMN IF NOT EXISTS "received_qty" numeric(12, 3);

-- আগের সব ট্রান্সফার "গৃহীত" (তখন সাথে সাথেই স্টকে ঢুকত)
UPDATE "transfers" SET received_date = doc_date, received_at = created_at, received_by = created_by
WHERE status = 'received' AND received_date IS NULL;
UPDATE "transfer_lines" SET received_qty = qty WHERE received_qty IS NULL
  AND transfer_id IN (SELECT id FROM transfers WHERE status = 'received');

-- নতুন অনুমতি: ট্রান্সফার গ্রহণ (Receive) — যাদের ট্রান্সফারের অনুমতি আছে তাদেরও দেওয়া হলো
INSERT INTO "function_codes" ("code", "module", "name_en", "name_bn") VALUES
  ('transfers.receive', 'inventory', 'Warehouse transfers — receive', 'ওয়্যারহাউস ট্রান্সফার — গ্রহণ (Receive)')
ON CONFLICT ("code") DO UPDATE SET "module" = EXCLUDED."module", "name_en" = EXCLUDED."name_en", "name_bn" = EXCLUDED."name_bn";

INSERT INTO "role_functions" ("role_id", "function_code")
SELECT DISTINCT rf."role_id", 'transfers.receive' FROM "role_functions" rf WHERE rf."function_code" = 'transfers.manage'
ON CONFLICT DO NOTHING;

SELECT 'ট্রান্সফার গ্রহণ (Receive) সম্পন্ন' AS status;
