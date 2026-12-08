-- বিক্রয় ও ক্রয়ের প্রতিটা লাইনে মন্তব্য (Remarks)
-- Neon SQL Editor-এ একবার চালান

ALTER TABLE "sale_lines" ADD COLUMN IF NOT EXISTS "remarks" varchar(200);
ALTER TABLE "purchase_lines" ADD COLUMN IF NOT EXISTS "remarks" varchar(200);

SELECT 'লাইনের মন্তব্য (Remarks) যোগ সম্পন্ন' AS status;
