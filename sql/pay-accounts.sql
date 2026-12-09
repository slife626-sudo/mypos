-- ════════════════════════════════════════════════════════════════
--  বিক্রয়/ক্রয়/ফেরতে Account list-এর যেকোনো নগদ/ব্যাংক খাত
--  সিস্টেমের ৪টা খাত আগের মতো: cash, bkash, nagad, bank (card → bank)
--  পরে যোগ করা খাত: "acc:<id>" — যেমন acc:31
--  আগের সব হিসাব একই থাকে। বারবার চালালেও সমস্যা নেই।
-- ════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION pay_acct(p_method text) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN p_method ~ '^acc:[0-9]{1,9}$' THEN (SELECT id FROM accounts WHERE id = substr(p_method, 5)::int AND is_cash)
    ELSE acct(CASE p_method WHEN 'bkash' THEN 'bkash' WHEN 'nagad' THEN 'nagad'
                            WHEN 'bank' THEN 'bank' WHEN 'card' THEN 'bank' ELSE 'cash' END)
  END
$$;

-- ফেরতের মাধ্যমের ঘর একটু বড় (acc:123456 ধরার জন্য)
ALTER TABLE sale_returns     ALTER COLUMN refund_method TYPE varchar(20);
ALTER TABLE purchase_returns ALTER COLUMN refund_method TYPE varchar(20);
