-- MY ERP — ড্যাশবোর্ডের মাসিক বিক্রয় টার্গেট
-- Neon SQL Editor-এ চালান। দুবার চালালেও সমস্যা নেই।
CREATE TABLE IF NOT EXISTS "sales_targets" (
  "id" serial PRIMARY KEY NOT NULL,
  "month" date NOT NULL,
  "warehouse_id" integer,
  "amount" numeric(14, 2) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_targets_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE cascade
);
-- মাস + শাখা (শাখা না দিলে = সব শাখা মিলে) — একটাই টার্গেট
CREATE UNIQUE INDEX IF NOT EXISTS "sales_targets_month_wh_uq" ON "sales_targets" ("month", "warehouse_id") NULLS NOT DISTINCT;

-- ঘণ্টাভিত্তিক বিক্রি দ্রুত আনার জন্য
CREATE INDEX IF NOT EXISTS "sales_created_idx" ON "sales" ("created_at");

SELECT 'ড্যাশবোর্ড টেবিল সম্পন্ন' AS status;
