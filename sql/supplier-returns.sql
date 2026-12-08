-- ক্রয়ে ডেলিভারি/সার্ভিস চার্জ + সাপ্লায়ার ধরে ফেরত (একাধিক ক্রয় থেকে একসাথে)
-- Neon SQL Editor-এ একবার চালান (customer-returns.sql-এর পরে)

ALTER TABLE "purchases" ADD COLUMN IF NOT EXISTS "service_charge" numeric(14, 2) DEFAULT '0' NOT NULL;
ALTER TABLE "purchase_returns" ADD COLUMN IF NOT EXISTS "charge_refund" numeric(14, 2) DEFAULT '0' NOT NULL;
ALTER TABLE "purchase_returns" ADD COLUMN IF NOT EXISTS "refund_method" varchar(10);
ALTER TABLE "purchase_returns" ADD COLUMN IF NOT EXISTS "batch_id" integer;
CREATE INDEX IF NOT EXISTS "purchase_returns_batch_idx" ON "purchase_returns" ("batch_id");

-- ক্রয়ের ডেলিভারি/পরিবহন খরচের খাত
INSERT INTO "accounts" ("code", "name", "name_bn", "type", "is_cash", "sys_key")
SELECT '5300', 'Purchase delivery / service charge', 'ক্রয়ের ডেলিভারি / পরিবহন খরচ', 'expense', false, 'purchase_charge'
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE sys_key = 'purchase_charge') ON CONFLICT DO NOTHING;
INSERT INTO "accounts" ("code", "name", "name_bn", "type", "is_cash", "sys_key")
SELECT '5301', 'Purchase delivery / service charge', 'ক্রয়ের ডেলিভারি / পরিবহন খরচ', 'expense', false, 'purchase_charge'
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE sys_key = 'purchase_charge') ON CONFLICT DO NOTHING;

-- ক্রয়: স্টক (বইয়ের দামে) + ডেলিভারি চার্জ আলাদা খরচে / দেনা
CREATE OR REPLACE FUNCTION post_purchase(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE p record; e integer; v_inv numeric;
BEGIN
  PERFORM je_clear('purchase', p_id);
  SELECT * INTO p FROM purchases WHERE id = p_id;
  IF NOT FOUND OR p.status <> 'posted' THEN RETURN; END IF;
  SELECT round(coalesce(sum(qty * unit_cost), 0), 2) INTO v_inv FROM stock_movements WHERE ref_type = 'purchase' AND ref_id = p_id;
  e := je_new(p.doc_date, 'purchase', p_id, p.note);
  PERFORM je_line(e, acct('inventory'), v_inv, NULL, NULL);
  PERFORM je_line(e, acct('purchase_adjust'), (p.total - p.service_charge) - v_inv, NULL, NULL);
  PERFORM je_line(e, acct('purchase_charge'), p.service_charge, NULL, NULL);
  PERFORM je_line(e, acct('ap'), -p.total, 'supplier', p.supplier_id);
  PERFORM je_line(e, acct('ap'), p.paid, 'supplier', p.supplier_id);
  PERFORM je_line(e, pay_acct(p.payment_method), -p.paid, NULL, NULL);
END $$;

-- ক্রয় ফেরত: চার্জ ফেরত পেলে ডেলিভারি খরচ থেকে কমে
CREATE OR REPLACE FUNCTION post_purchase_return(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; p record; e integer; v_inv numeric;
BEGIN
  PERFORM je_clear('purchase_return', p_id);
  SELECT * INTO r FROM purchase_returns WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO p FROM purchases WHERE id = r.purchase_id;
  SELECT round(coalesce(sum(-qty * unit_cost), 0), 2) INTO v_inv FROM stock_movements WHERE ref_type = 'purchase_return' AND ref_id = p_id;
  e := je_new(r.doc_date, 'purchase_return', p_id, r.note);
  PERFORM je_line(e, acct('ap'), r.total, 'supplier', p.supplier_id);
  PERFORM je_line(e, acct('inventory'), -v_inv, NULL, NULL);
  PERFORM je_line(e, acct('purchase_adjust'), -((r.total - r.charge_refund) - v_inv), NULL, NULL);
  PERFORM je_line(e, acct('purchase_charge'), -r.charge_refund, NULL, NULL);
  PERFORM je_line(e, pay_acct(coalesce(r.refund_method, p.payment_method)), r.refunded, NULL, NULL);
  PERFORM je_line(e, acct('ap'), -r.refunded, 'supplier', p.supplier_id);
END $$;

SELECT count(post_purchase(id)) AS reposted_purchases FROM purchases WHERE status = 'posted';
SELECT count(post_purchase_return(id)) AS reposted_purchase_returns FROM purchase_returns;

SELECT 'ক্রয়ের চার্জ ও সাপ্লায়ার ধরে ফেরত সম্পন্ন' AS status,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_should_be_0;
