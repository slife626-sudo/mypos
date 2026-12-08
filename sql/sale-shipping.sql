-- ════════════════════════════════════════════════════════════════
--  বিক্রয়ের শিপিং / প্রাপক ও প্রেরকের তথ্য (ডেলিভারি চালান)
--  হিসাবের কোনো পরিবর্তন নেই — বাকি/লেজার কাস্টমারের নামেই থাকে।
--  বারবার চালালেও সমস্যা নেই।
-- ════════════════════════════════════════════════════════════════

ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_name    varchar(200);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_phone   varchar(50);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_address text;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_date    date;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS ship_note    varchar(300);
-- প্রেরক: খালি থাকলে কোম্পানির নাম / শোরুমের ঠিকানা / ফোন
ALTER TABLE sales ADD COLUMN IF NOT EXISTS from_name    varchar(200);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS from_phone   varchar(50);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS from_address text;

CREATE INDEX IF NOT EXISTS sales_ship_phone_idx ON sales (ship_phone) WHERE ship_phone IS NOT NULL;
