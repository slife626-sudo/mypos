-- ════════════════════════════════════════════════════════════════
--  বই প্রোডাকশন, ২য় অংশ: স্টকের কাগজ, আগের প্লেট, আগে থেকে জমা থাকা ভিতর/কভার
--  production.sql চালানোর পরে এটা একবার চালান। বারবার চালালেও সমস্যা নেই, আগের লেখা বদলায় না।
-- ════════════════════════════════════════════════════════════════

-- প্লেট আগে থেকেই বানানো আছে (নতুন বিল লাগবে না)
ALTER TABLE production_steps ADD COLUMN IF NOT EXISTS ready boolean NOT NULL DEFAULT false;

-- গুদামের স্টক থেকে নেওয়া কাগজ: method = 'stock'
ALTER TABLE production_costs ADD COLUMN IF NOT EXISTS stock_item_id integer REFERENCES items(id) ON DELETE RESTRICT;
ALTER TABLE production_costs ADD COLUMN IF NOT EXISTS stock_qty numeric(14, 3);
ALTER TABLE production_costs DROP CONSTRAINT IF EXISTS production_costs_stock_chk;
ALTER TABLE production_costs ADD CONSTRAINT production_costs_stock_chk CHECK ((method = 'stock') = (stock_item_id IS NOT NULL) AND (method <> 'stock' OR (stock_qty > 0 AND supplier_id IS NULL)));

-- kind 'open' = সফটওয়্যার চালুর আগের জমা মাল
ALTER TABLE production_moves DROP CONSTRAINT IF EXISTS production_moves_kind_chk;
ALTER TABLE production_moves ADD CONSTRAINT production_moves_kind_chk CHECK (kind IN ('carry', 'loss', 'diff', 'open'));

CREATE OR REPLACE FUNCTION post_production_cost(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c record; e integer;
BEGIN
  PERFORM je_clear('production_cost', p_id);
  SELECT * INTO c FROM production_costs WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  e := je_new(c.doc_date, 'production_cost', p_id,
    (SELECT concat_ws(' · ', 'PO-' || lpad(c.order_id::text, 6, '0'), coalesce(nullif(i.name_bn, ''), i.name),
            CASE s.lane WHEN 'inner' THEN 'ভিতর: ' WHEN 'cover' THEN 'কভার: ' ELSE '' END || s.name,
            CASE c.kind WHEN 'paper' THEN 'কাগজ' WHEN 'other' THEN 'অন্যান্য' END,
            CASE WHEN c.method = 'stock' THEN 'স্টক থেকে' END, c.note)
       FROM production_orders o JOIN items i ON i.id = o.item_id JOIN production_steps s ON s.id = c.step_id WHERE o.id = c.order_id));
  PERFORM je_line(e, acct('wip'), c.amount, NULL, NULL);
  IF c.method = 'stock' THEN
    PERFORM je_line(e, acct('inventory'), -c.amount, NULL, NULL);
    RETURN;
  END IF;
  IF c.supplier_id IS NOT NULL THEN
    PERFORM je_line(e, acct('ap'), -c.amount, 'supplier', c.supplier_id);
    IF c.method <> 'due' THEN PERFORM je_line(e, acct('ap'), c.amount, 'supplier', c.supplier_id); END IF;
  END IF;
  IF c.method <> 'due' THEN PERFORM je_line(e, pay_acct(c.method), -c.amount, NULL, NULL); END IF;
END $$;

-- আগের জমা মাল: উৎপাদনাধীন মাল বাড়ে, বিপরীতে প্রারম্ভিক ব্যালান্স (লাভ-ক্ষতিতে যায় না)
CREATE OR REPLACE FUNCTION post_production_move(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE m record; e integer; memo text;
BEGIN
  PERFORM je_clear('production_loss', p_id);
  PERFORM je_clear('production_open', p_id);
  SELECT * INTO m FROM production_moves WHERE id = p_id;
  IF NOT FOUND OR m.kind = 'carry' OR m.value = 0 THEN RETURN; END IF;
  SELECT concat_ws(' · ', 'PO-' || lpad(m.order_id::text, 6, '0'), coalesce(nullif(i.name_bn, ''), i.name),
         CASE m.kind WHEN 'diff' THEN 'বন্ধের সময় অবশিষ্ট খরচ' WHEN 'open' THEN 'আগের মজুদ ' || m.qty || 'টা' ELSE m.qty || 'টা বাদ' END, m.note)
    INTO memo FROM production_orders o JOIN items i ON i.id = o.item_id WHERE o.id = m.order_id;
  IF m.kind = 'open' THEN
    e := je_new(m.doc_date, 'production_open', p_id, memo);
    PERFORM je_line(e, acct('wip'), m.value, NULL, NULL);
    PERFORM je_line(e, acct('opening'), -m.value, NULL, NULL);
  ELSE
    e := je_new(m.doc_date, 'production_loss', p_id, memo);
    PERFORM je_line(e, acct('inv_adjust'), m.value, NULL, NULL);
    PERFORM je_line(e, acct('wip'), -m.value, NULL, NULL);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION trg_production() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = 'production_costs' THEN
      PERFORM je_clear('production_cost', OLD.id);
      -- কাগজের খরচ মুছলে কাগজ আবার গুদামের স্টকে ফেরে
      DELETE FROM stock_movements WHERE ref_type = 'production_use' AND ref_id = OLD.id;
    ELSIF TG_TABLE_NAME = 'production_deliveries' THEN PERFORM je_clear('production', OLD.id);
    ELSE
      PERFORM je_clear('production_loss', OLD.id);
      PERFORM je_clear('production_open', OLD.id);
    END IF;
  ELSIF TG_TABLE_NAME = 'production_costs' THEN PERFORM post_production_cost(NEW.id);
  ELSIF TG_TABLE_NAME = 'production_deliveries' THEN PERFORM post_production(NEW.id);
  ELSE PERFORM post_production_move(NEW.id);
  END IF;
  RETURN NULL;
END $$;

-- যাচাই: ready_1 = 1, stock_2 = 2, difference_0 = 0 আসবে
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'production_steps' AND column_name = 'ready') AS ready_1,
       (SELECT count(*) FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'production_costs' AND column_name IN ('stock_item_id', 'stock_qty')) AS stock_2,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_0;
