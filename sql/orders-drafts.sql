-- বিক্রয়ের ড্রাফট = অর্ডার বক্স (স্টক কম / ইকমার্স / মেসেঞ্জার / হোয়াটসঅ্যাপ / কল)
-- ক্রয়ের চাহিদা তালিকা (সব ওয়্যারহাউস মিলে)
-- sale-drafts.sql চালানোর পরে Neon SQL Editor-এ একবার চালান

ALTER TABLE "sale_drafts" ADD COLUMN IF NOT EXISTS "source" varchar(20) DEFAULT 'manual' NOT NULL;
ALTER TABLE "sale_drafts" ADD COLUMN IF NOT EXISTS "contact" varchar(200);
CREATE INDEX IF NOT EXISTS "sale_drafts_source_idx" ON "sale_drafts" ("source");
-- ড্রাফটে ওয়্যারহাউস থাকে না — যে ফাইনাল করবে তার ওয়্যারহাউস থেকে স্টক যাবে
UPDATE "sale_drafts" SET warehouse_id = NULL WHERE warehouse_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS "purchase_requests" (
  "id" serial PRIMARY KEY,
  "item_id" integer NOT NULL REFERENCES "items"("id") ON DELETE cascade,
  "qty" numeric(12, 3) NOT NULL,
  "warehouse_id" integer REFERENCES "warehouses"("id") ON DELETE set null,
  "note" varchar(300),
  -- open (চাহিদা) | purchased (কেনা হয়েছে) | cancelled
  "status" varchar(12) DEFAULT 'open' NOT NULL,
  "purchase_id" integer REFERENCES "purchases"("id") ON DELETE set null,
  "requested_by" integer REFERENCES "users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "purchase_requests_status_idx" ON "purchase_requests" ("status");
CREATE INDEX IF NOT EXISTS "purchase_requests_item_idx" ON "purchase_requests" ("item_id");

SELECT 'অর্ডার বক্স ও ক্রয়ের চাহিদা তালিকা সম্পন্ন' AS status;
