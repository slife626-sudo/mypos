-- ওয়্যারহাউস ট্রান্সফার: মালের অবস্থা (ভালো/ক্ষতিগ্রস্ত), সেই সময়ের মুদ্রিত মূল্য ও ক্রয়মূল্য
-- Neon SQL Editor-এ একবার চালান

ALTER TABLE "transfer_lines" ADD COLUMN IF NOT EXISTS "condition" varchar(10) DEFAULT 'good' NOT NULL;
ALTER TABLE "transfer_lines" ADD COLUMN IF NOT EXISTS "sale_price" numeric(14, 2) DEFAULT '0' NOT NULL;
ALTER TABLE "transfer_lines" ADD COLUMN IF NOT EXISTS "unit_cost" numeric(14, 2) DEFAULT '0' NOT NULL;

-- পুরনো ট্রান্সফারে বর্তমান দাম বসানো (শুধু দেখানোর জন্য)
UPDATE "transfer_lines" tl SET sale_price = i.sale_price, unit_cost = i.purchase_price
FROM items i WHERE i.id = tl.item_id AND tl.sale_price = 0 AND tl.unit_cost = 0;

SELECT 'ট্রান্সফার আপডেট সম্পন্ন' AS status;
