-- কাস্টমার ধরে ফেরত (একাধিক ইনভয়েস থেকে একসাথে) ও ডেলিভারি/সার্ভিস চার্জ ফেরত
-- Neon SQL Editor-এ একবার চালান (sale-discount.sql-এর পরে)

ALTER TABLE "sale_returns" ADD COLUMN IF NOT EXISTS "charge_refund" numeric(14, 2) DEFAULT '0' NOT NULL;
ALTER TABLE "sale_returns" ADD COLUMN IF NOT EXISTS "refund_method" varchar(10);
ALTER TABLE "sale_returns" ADD COLUMN IF NOT EXISTS "batch_id" integer;
CREATE INDEX IF NOT EXISTS "sale_returns_batch_idx" ON "sale_returns" ("batch_id");

-- ফেরতের পোস্টিং: বইয়ের দাম "বিক্রয় ফেরত" খাতে, চার্জ ফেরত হলে "সার্ভিস চার্জ আয়" থেকে কমে
CREATE OR REPLACE FUNCTION post_sale_return(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; s record; e integer; v_cost numeric;
BEGIN
  PERFORM je_clear('sale_return', p_id);
  SELECT * INTO r FROM sale_returns WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO s FROM sales WHERE id = r.sale_id;
  SELECT coalesce(sum(qty * unit_cost), 0) INTO v_cost FROM stock_movements WHERE ref_type = 'sale_return' AND ref_id = p_id;
  e := je_new(r.doc_date, 'sale_return', p_id, r.note);
  PERFORM je_line(e, acct('sales_return'), r.total - r.charge_refund, NULL, NULL);
  PERFORM je_line(e, acct('service_charge'), r.charge_refund, NULL, NULL);
  PERFORM je_line(e, acct('ar'), -r.total, 'customer', s.customer_id);
  PERFORM je_line(e, acct('inventory'), v_cost, NULL, NULL);
  PERFORM je_line(e, acct('cogs'), -v_cost, NULL, NULL);
  PERFORM je_line(e, acct('ar'), r.refunded, 'customer', s.customer_id);
  PERFORM je_line(e, pay_acct(coalesce(r.refund_method, s.payment_method)), -r.refunded, NULL, NULL);
END $$;

SELECT count(post_sale_return(id)) AS reposted_returns FROM sale_returns;

SELECT 'কাস্টমার ধরে ফেরত সম্পন্ন' AS status,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_should_be_0;
