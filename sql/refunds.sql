-- লেনদেন (Transactions) পেইজ ও রিফান্ড
-- Neon SQL Editor-এ একবার চালান (dashboard.sql-এর পরে)

-- ১. রিফান্ডের দুই ধরন ভাউচারে যোগ (ধরনের নাম লম্বা — কলাম বড় করা হলো; loan_collect-ও এতে ঠিক হবে)
ALTER TABLE "vouchers" ALTER COLUMN "kind" TYPE varchar(20);
ALTER TABLE "vouchers" DROP CONSTRAINT IF EXISTS "vouchers_kind_chk";
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_kind_chk" CHECK ("kind" IN
  ('receive', 'payment', 'expense', 'income', 'transfer', 'writeoff', 'loan_take', 'loan_repay', 'loan_give', 'loan_collect',
   'refund_customer', 'refund_supplier'));

-- ২. ভাউচার পোস্টিং (রিফান্ডসহ)
CREATE OR REPLACE FUNCTION post_voucher(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v record; e integer;
BEGIN
  PERFORM je_clear('voucher', p_id);
  SELECT * INTO v FROM vouchers WHERE id = p_id;
  IF NOT FOUND OR v.status <> 'posted' THEN RETURN; END IF;
  e := je_new(v.doc_date, 'voucher', p_id, v.note);
  IF v.kind = 'receive' THEN              -- কাস্টমার থেকে আদায়
    PERFORM je_line(e, v.account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, acct('ar'), -v.amount, 'customer', v.party_id);
  ELSIF v.kind = 'payment' THEN           -- সাপ্লায়ারকে পরিশোধ
    PERFORM je_line(e, acct('ap'), v.amount, 'supplier', v.party_id);
    PERFORM je_line(e, v.account_id, -v.amount, NULL, NULL);
  ELSIF v.kind = 'refund_customer' THEN   -- কাস্টমারকে টাকা ফেরত দেওয়া
    PERFORM je_line(e, acct('ar'), v.amount, 'customer', v.party_id);
    PERFORM je_line(e, v.account_id, -v.amount, NULL, NULL);
  ELSIF v.kind = 'refund_supplier' THEN   -- সাপ্লায়ার থেকে টাকা ফেরত পাওয়া
    PERFORM je_line(e, v.account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, acct('ap'), -v.amount, 'supplier', v.party_id);
  ELSIF v.kind = 'writeoff' THEN          -- আদায় হবে না এমন বাকি খরচে
    PERFORM je_line(e, acct('bad_debt'), v.amount, NULL, NULL);
    PERFORM je_line(e, acct('ar'), -v.amount, 'customer', v.party_id);
  ELSIF v.kind IN ('expense', 'loan_repay', 'loan_give', 'transfer') THEN
    PERFORM je_line(e, v.counter_account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, v.account_id, -v.amount, NULL, NULL);
  ELSIF v.kind IN ('income', 'loan_take', 'loan_collect') THEN
    PERFORM je_line(e, v.account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, v.counter_account_id, -v.amount, NULL, NULL);
  END IF;
END $$;

-- ৩. লেনদেন পেইজের অনুমতি
INSERT INTO "function_codes" ("code", "module", "name_en", "name_bn") VALUES
  ('transactions.view', 'accounting', 'Transactions (all journal entries) — view', 'লেনদেন (সব জার্নাল এন্ট্রি) — দেখা')
ON CONFLICT ("code") DO UPDATE SET "module" = EXCLUDED."module", "name_en" = EXCLUDED."name_en", "name_bn" = EXCLUDED."name_bn";

INSERT INTO "role_functions" ("role_id", "function_code")
SELECT r."id", f."code" FROM "roles" r CROSS JOIN "function_codes" f WHERE r."name" = 'Administrator'
ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS "vouchers_kind_date_idx" ON "vouchers" ("kind", "doc_date");

SELECT 'লেনদেন ও রিফান্ড সম্পন্ন' AS status,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_should_be_0;
