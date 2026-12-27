-- বিক্রয়ে ভাংতি ছাড়: discount-এর ভেতরেই ধরা আছে, এই কলাম শুধু বিলে আলাদা লাইনে দেখাতে
-- phase2.sql-এর পরে Neon SQL Editor-এ একবার চালান। আবার চালালেও সমস্যা নেই, আগের বিক্রয় বদলাবে না।
ALTER TABLE sales ADD COLUMN IF NOT EXISTS round_off numeric(14, 2) NOT NULL DEFAULT 0;
