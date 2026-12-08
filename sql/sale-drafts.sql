-- বিক্রয়ের ড্রাফট: স্টকে না থাকলে ভাউচার ড্রাফট হিসেবে রেখে পরে সম্পন্ন করা
-- Neon SQL Editor-এ একবার চালান

CREATE TABLE IF NOT EXISTS "sale_drafts" (
  "id" serial PRIMARY KEY,
  "warehouse_id" integer REFERENCES "warehouses"("id") ON DELETE set null,
  "customer_id" integer REFERENCES "customers"("id") ON DELETE set null,
  "data" jsonb NOT NULL,
  "item_count" integer DEFAULT 0 NOT NULL,
  "total" numeric(14, 2) DEFAULT '0' NOT NULL,
  "note" text,
  "created_by" integer REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "sale_drafts_wh_idx" ON "sale_drafts" ("warehouse_id");

SELECT 'বিক্রয়ের ড্রাফট সম্পন্ন' AS status;
