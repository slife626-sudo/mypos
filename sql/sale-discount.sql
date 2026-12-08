-- বিক্রয়: লাইনের ছাড়ের ক্যাটাগরি, সার্ভিস চার্জ, আলাদা "বিক্রয় ছাড়" ও "সার্ভিস চার্জ আয়" খাত
-- Neon SQL Editor-এ একবার চালান (contacts.sql-এর পরে)

ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "service_charge" numeric(14, 2) DEFAULT '0' NOT NULL;
ALTER TABLE "sale_lines" ADD COLUMN IF NOT EXISTS "price_tier" varchar(20);

INSERT INTO "accounts" ("code", "name", "name_bn", "type", "is_cash", "sys_key") VALUES
  ('4020', 'Sales discount', 'বিক্রয় ছাড় / কমিশন', 'income', false, 'sales_discount'),
  ('4110', 'Service charge income', 'সার্ভিস চার্জ আয়', 'income', false, 'service_charge')
ON CONFLICT DO NOTHING;
-- কোড আগে থেকে অন্য খাতে থাকলে sys_key দিয়ে আবার চেষ্টা
INSERT INTO "accounts" ("code", "name", "name_bn", "type", "is_cash", "sys_key")
SELECT '4021', 'Sales discount', 'বিক্রয় ছাড় / কমিশন', 'income', false, 'sales_discount'
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE sys_key = 'sales_discount') ON CONFLICT DO NOTHING;
INSERT INTO "accounts" ("code", "name", "name_bn", "type", "is_cash", "sys_key")
SELECT '4111', 'Service charge income', 'সার্ভিস চার্জ আয়', 'income', false, 'service_charge'
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE sys_key = 'service_charge') ON CONFLICT DO NOTHING;

-- বিক্রয় পোস্টিং: বিক্রয় পূর্ণ দামে, ছাড় আলাদা খাতে, সার্ভিস চার্জ আয়ে
--   ডেবিট: পাওনা (মোট) + বিক্রয় ছাড়      ক্রেডিট: বিক্রয় (পূর্ণ দাম) + সার্ভিস চার্জ
CREATE OR REPLACE FUNCTION post_sale(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s record; e integer; v_cost numeric; v_gross numeric; v_disc numeric;
BEGIN
  PERFORM je_clear('sale', p_id);
  SELECT * INTO s FROM sales WHERE id = p_id;
  IF NOT FOUND OR s.status <> 'posted' THEN RETURN; END IF;
  SELECT coalesce(sum(-qty * unit_cost), 0) INTO v_cost FROM stock_movements WHERE ref_type = 'sale' AND ref_id = p_id;
  SELECT round(coalesce(sum(qty * unit_price), 0), 2) INTO v_gross FROM sale_lines WHERE sale_id = p_id;
  v_disc := v_gross + s.service_charge - s.total;   -- লাইনের ছাড় + মোট ছাড় (রাউন্ডিংসহ)
  IF v_disc < 0 THEN v_gross := v_gross - v_disc; v_disc := 0; END IF;
  e := je_new(s.doc_date, 'sale', p_id, s.note);
  PERFORM je_line(e, acct('ar'), s.total, 'customer', s.customer_id);
  PERFORM je_line(e, acct('sales_discount'), v_disc, NULL, NULL);
  PERFORM je_line(e, acct('sales'), -v_gross, NULL, NULL);
  PERFORM je_line(e, acct('service_charge'), -s.service_charge, NULL, NULL);
  PERFORM je_line(e, acct('cogs'), v_cost, NULL, NULL);
  PERFORM je_line(e, acct('inventory'), -v_cost, NULL, NULL);
  PERFORM je_line(e, pay_acct(s.payment_method), s.paid, NULL, NULL);
  PERFORM je_line(e, acct('ar'), -s.paid, 'customer', s.customer_id);
END $$;

-- পুরনো বিক্রয়গুলো নতুন নিয়মে আবার পোস্ট (ছাড় আলাদা খাতে আসবে)
SELECT count(post_sale(id)) AS reposted_sales FROM sales WHERE status = 'posted';

SELECT 'বিক্রয় ছাড় ও সার্ভিস চার্জ সম্পন্ন' AS status,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_should_be_0;
