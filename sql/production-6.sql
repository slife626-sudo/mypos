-- ════════════════════════════════════════════════════════════════
--  বই প্রোডাকশন, ৬ষ্ঠ অংশ: কবে দিতে হবে, জরুরি কাজ, কোন কাজে কত কাগজ, আর কাগজের স্টকের সাথে যোগ
--  production-5.sql চালানোর পরে এটা একবার চালান। বারবার চালালেও সমস্যা নেই, আগের লেখা বদলায় না।
-- ════════════════════════════════════════════════════════════════

-- কবে দেওয়ার কথা
ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS due_date date;
-- জরুরি: সময়সূচিতে সবার আগে
ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS rush boolean NOT NULL DEFAULT false;
-- হাতে লেখা কাগজের হিসাব [{name, reams, lane}]; খালি থাকলে কোটেশন থেকে
ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS papers jsonb;
-- দরের তালিকার কাগজ স্টকের কোন আইটেম
ALTER TABLE production_rates ADD COLUMN IF NOT EXISTS stock_item_id integer REFERENCES items(id) ON DELETE SET NULL;

-- যাচাই: cols_4 = 4 আসবে
SELECT count(*) AS cols_4 FROM information_schema.columns WHERE table_schema = current_schema()
  AND ((table_name = 'production_orders' AND column_name IN ('due_date', 'rush', 'papers')) OR (table_name = 'production_rates' AND column_name = 'stock_item_id'));
