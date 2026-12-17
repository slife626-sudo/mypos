-- ════════════════════════════════════════════════════════════════
--  আদায় সহকারী: কে কবে টাকা দেওয়ার কথা দিল, আর ঋণ/অগ্রিমের খাত কোন ধরনের
--  বারবার চালালেও সমস্যা নেই, আগের কোনো হিসাব বদলায় না।
-- ════════════════════════════════════════════════════════════════

-- ফোনে কথা হলে: কবে কত দেবে, বা শুধু কথা হলো
CREATE TABLE IF NOT EXISTS party_followups (
  id serial PRIMARY KEY,
  -- customer = কাস্টমার, loan = ধার দেওয়া খাত (accounts.id)
  party_type varchar(10) NOT NULL CHECK (party_type IN ('customer', 'loan')),
  party_id integer NOT NULL,
  promise_date date,
  amount numeric(14, 2) CHECK (amount > 0),
  note varchar(300),
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS party_followups_party_idx ON party_followups (party_type, party_id, id);

-- ঋণের খাতের ধরন: loan = ধার, staff = কর্মচারীর অগ্রিম, deposit = জামানত, none = ঋণ নয় (আসবাব, মেশিন…)
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS loan_type varchar(8);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS loan_phone varchar(50);
-- একই মানুষ কাস্টমারও হলে
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS loan_customer_id integer REFERENCES customers(id) ON DELETE SET NULL;

-- যাচাই: table_1 = 1 আর cols_3 = 3 আসবে
SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'party_followups') AS table_1,
       (SELECT count(*) FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'accounts' AND column_name IN ('loan_type', 'loan_phone', 'loan_customer_id')) AS cols_3;
