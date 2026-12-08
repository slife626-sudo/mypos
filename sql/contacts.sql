-- কাস্টমার/সাপ্লায়ার এক ফর্মে: দামের ক্যাটাগরি ও কাস্টমার↔সাপ্লায়ার সংযোগ
-- Neon SQL Editor-এ একবার চালান

ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "price_tier" varchar(20);
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "supplier_id" integer;
DO $$ BEGIN
  ALTER TABLE "customers" ADD CONSTRAINT "customers_supplier_id_suppliers_id_fk"
    FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "customers_supplier_uq" ON "customers" ("supplier_id") WHERE "supplier_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "suppliers_phone_idx" ON "suppliers" ("phone");

SELECT 'কাস্টমার/সাপ্লায়ার আপডেট সম্পন্ন' AS status;
