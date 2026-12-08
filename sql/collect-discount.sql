-- আদায়ে ছাড় (কাস্টমার): কাস্টমারের বাকি কমে, "বিক্রয় ছাড়" খাতে যায়
-- আদায়ের সাথে দিলে আলাদা ভাউচার (CD বা WO) তৈরি হয়, linked_id দিয়ে আদায়ের (RV) সাথে যুক্ত
-- supplier-commission.sql-এর পরে Neon SQL Editor-এ একবার চালান

-- নতুন ধরন "commission" (নগদ/ব্যাংক হিসাব লাগে না)
ALTER TABLE "vouchers" DROP CONSTRAINT IF EXISTS "vouchers_kind_chk";
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_kind_chk" CHECK ("kind" IN
  ('receive', 'payment', 'expense', 'income', 'transfer', 'writeoff', 'loan_take', 'loan_repay', 'loan_give', 'loan_collect',
   'refund_customer', 'refund_supplier', 'commission', 'collect_discount'));
ALTER TABLE "vouchers" DROP CONSTRAINT IF EXISTS "vouchers_account_chk";
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_account_chk" CHECK ("kind" IN ('writeoff', 'commission', 'collect_discount') OR "account_id" IS NOT NULL);

ALTER TABLE "vouchers" ADD COLUMN IF NOT EXISTS "linked_id" integer;
DO $$ BEGIN
  ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_linked_id_fk" FOREIGN KEY ("linked_id") REFERENCES "vouchers"("id") ON DELETE set null;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "vouchers_linked_idx" ON "vouchers" ("linked_id");

INSERT INTO "accounts" ("code", "name", "name_bn", "type", "is_cash", "sys_key")
VALUES ('4120', 'Purchase commission received', 'ক্রয় কমিশন আয় (সাপ্লায়ার থেকে)', 'income', false, 'purchase_commission')
ON CONFLICT ("code") DO UPDATE SET sys_key = EXCLUDED.sys_key;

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
  ELSIF v.kind = 'commission' THEN        -- সাপ্লায়ারের কমিশন / ছাড়: দেনা কমে, আয় বাড়ে
    PERFORM je_line(e, acct('ap'), v.amount, 'supplier', v.party_id);
    PERFORM je_line(e, acct('purchase_commission'), -v.amount, NULL, NULL);
  ELSIF v.kind = 'collect_discount' THEN  -- আদায়ের সময় কাস্টমারকে ছাড়: বাকি কমে, বিক্রয় ছাড় খাতে
    PERFORM je_line(e, acct('sales_discount'), v.amount, NULL, NULL);
    PERFORM je_line(e, acct('ar'), -v.amount, 'customer', v.party_id);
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

SELECT 'আদায়ে ছাড় সম্পন্ন' AS status,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_should_be_0;
