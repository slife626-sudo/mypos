-- ════════════════════════════════════════════════════════════════
--  বই প্রোডাকশন, ৫ম অংশ: কাগজের শিটের মাপ (২৩×৩৬, ২০×৩০…), যাতে এক শিটে কয় ফর্মা বসে সিস্টেম নিজে বের করে
--  production-4.sql চালানোর পরে এটা একবার চালান। বারবার চালালেও সমস্যা নেই, আগের দর বদলায় না।
-- ════════════════════════════════════════════════════════════════

ALTER TABLE production_rates ADD COLUMN IF NOT EXISTS sheet varchar(9) NOT NULL DEFAULT '23x36';

-- যাচাই: sheet_1 = 1 আসবে
SELECT count(*) AS sheet_1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'production_rates' AND column_name = 'sheet';
