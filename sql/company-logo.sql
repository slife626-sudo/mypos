-- কোম্পানির লোগো (ভাউচার ও ইনভয়েসের প্রিন্টে দেখায়)
-- phase1.sql-এর পরে Neon SQL Editor-এ একবার চালান। আবার চালালেও সমস্যা নেই, আগের লোগো মুছবে না।
ALTER TABLE companies ADD COLUMN IF NOT EXISTS logo_url varchar(1000);
