-- ════════════════════════════════════════════════════════════════
--  বই প্রোডাকশন, ৩য় অংশ: খরচের হিসাব ও কোটেশন, ক্লায়েন্টের কাজ ও বিল
--  production.sql ও production-2.sql চালানোর পরে এটা একবার চালান। বারবার চালালেও সমস্যা নেই, আগের লেখা বদলায় না।
-- ════════════════════════════════════════════════════════════════

-- কোটেশন / আনুমানিক খরচ
CREATE TABLE IF NOT EXISTS production_quotes (
  id serial PRIMARY KEY,
  doc_date date NOT NULL,
  kind varchar(6) NOT NULL DEFAULT 'client',
  shape varchar(4) NOT NULL DEFAULT 'book',
  title varchar(200) NOT NULL,
  spec text,
  item_id integer REFERENCES items(id) ON DELETE RESTRICT,
  customer_id integer REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name varchar(200),
  customer_phone varchar(50),
  qty integer NOT NULL CHECK (qty > 0),
  pages integer NOT NULL DEFAULT 0,
  forma_pages integer NOT NULL DEFAULT 16,
  lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- লাভের হার, রাউন্ড, অন্য পরিমাণ, মেয়াদ, বইয়ের গায়ের দাম ইত্যাদি
  opts jsonb NOT NULL DEFAULT '{}'::jsonb,
  cost_total numeric(14, 2) NOT NULL DEFAULT 0,
  price_total numeric(14, 2) NOT NULL DEFAULT 0,
  status varchar(8) NOT NULL DEFAULT 'open',
  order_id integer REFERENCES production_orders(id) ON DELETE SET NULL,
  note text,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT production_quotes_kind_chk CHECK (kind IN ('client', 'own')),
  CONSTRAINT production_quotes_shape_chk CHECK (shape IN ('book', 'flat')),
  CONSTRAINT production_quotes_status_chk CHECK (status IN ('open', 'accepted', 'lost'))
);
CREATE INDEX IF NOT EXISTS production_quotes_date_idx ON production_quotes (doc_date);

-- নিজের সেভ করা দরের তালিকা (বই, ক্যালেন্ডার, লিফলেট…)
CREATE TABLE IF NOT EXISTS production_rate_sets (
  id serial PRIMARY KEY,
  name varchar(80) NOT NULL,
  shape varchar(4) NOT NULL DEFAULT 'book',
  forma_pages integer NOT NULL DEFAULT 16,
  lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS production_rate_sets_name_uq ON production_rate_sets (name);

-- ক্লায়েন্টের কাজ: customer_id থাকলে বই গুদামে না গিয়ে ক্লায়েন্টের কাছে যায়, বিল হয়
ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS customer_id integer REFERENCES customers(id) ON DELETE RESTRICT;
ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS title varchar(200);
ALTER TABLE production_orders ADD COLUMN IF NOT EXISTS quote_id integer REFERENCES production_quotes(id) ON DELETE SET NULL;
ALTER TABLE production_deliveries ADD COLUMN IF NOT EXISTS sale_id integer REFERENCES sales(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS production_orders_customer_idx ON production_orders (customer_id);

-- ক্লায়েন্টের বিলে যে নামে লাইন বসে (সার্ভিস, তাই স্টক নেই)
INSERT INTO items (sku, name, name_bn, item_type)
SELECT 'PRINT-JOB', 'ছাপার কাজ', 'ছাপার কাজ', 'service'
WHERE NOT EXISTS (SELECT 1 FROM items WHERE sku = 'PRINT-JOB');

-- জার্নালের বিবরণে কাজের নাম (ক্লায়েন্টের কাজ হলে নিজের নাম)
CREATE OR REPLACE FUNCTION production_title(p_order integer) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT concat_ws(' · ', 'PO-' || lpad(o.id::text, 6, '0'), coalesce(nullif(o.title, ''), nullif(i.name_bn, ''), i.name))
    FROM production_orders o JOIN items i ON i.id = o.item_id WHERE o.id = p_order
$$;

CREATE OR REPLACE FUNCTION post_production_cost(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c record; e integer;
BEGIN
  PERFORM je_clear('production_cost', p_id);
  SELECT * INTO c FROM production_costs WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  e := je_new(c.doc_date, 'production_cost', p_id,
    (SELECT concat_ws(' · ', production_title(c.order_id),
            CASE WHEN s.lane = 'inner' AND EXISTS (SELECT 1 FROM production_steps x WHERE x.order_id = c.order_id AND x.lane = 'cover') THEN 'ভিতর: ' WHEN s.lane = 'cover' THEN 'কভার: ' ELSE '' END || s.name,
            CASE c.kind WHEN 'paper' THEN 'কাগজ' WHEN 'other' THEN 'অন্যান্য' END,
            CASE WHEN c.method = 'stock' THEN 'স্টক থেকে' END, c.note)
       FROM production_steps s WHERE s.id = c.step_id));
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

-- নিজের বই: বইয়ের স্টক বাড়ে। ক্লায়েন্টের কাজ: বিক্রিত পণ্যের খরচ (বিলের আয় আলাদা বিক্রয়ে)
CREATE OR REPLACE FUNCTION post_production(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE d record; e integer; v numeric;
BEGIN
  PERFORM je_clear('production', p_id);
  PERFORM je_clear('production_sale', p_id);
  SELECT * INTO d FROM production_deliveries WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  IF d.sale_id IS NOT NULL THEN
    v := round(d.qty * d.unit_cost, 2);
    IF v = 0 THEN RETURN; END IF;
    e := je_new(d.doc_date, 'production_sale', p_id, concat_ws(' · ', production_title(d.order_id), d.qty || 'টা ক্লায়েন্টকে'));
    PERFORM je_line(e, acct('cogs'), v, NULL, NULL);
    PERFORM je_line(e, acct('wip'), -v, NULL, NULL);
    RETURN;
  END IF;
  SELECT round(coalesce(sum(qty * unit_cost), 0), 2) INTO v FROM stock_movements WHERE ref_type = 'production' AND ref_id = p_id;
  IF v = 0 THEN RETURN; END IF;
  e := je_new(d.doc_date, 'production', p_id, concat_ws(' · ', production_title(d.order_id), d.qty || ' কপি গুদামে'));
  PERFORM je_line(e, acct('inventory'), v, NULL, NULL);
  PERFORM je_line(e, acct('wip'), -v, NULL, NULL);
END $$;

CREATE OR REPLACE FUNCTION post_production_move(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE m record; e integer; memo text;
BEGIN
  PERFORM je_clear('production_loss', p_id);
  PERFORM je_clear('production_open', p_id);
  SELECT * INTO m FROM production_moves WHERE id = p_id;
  IF NOT FOUND OR m.kind = 'carry' OR m.value = 0 THEN RETURN; END IF;
  memo := concat_ws(' · ', production_title(m.order_id),
    CASE m.kind WHEN 'diff' THEN 'বন্ধের সময় অবশিষ্ট খরচ' WHEN 'open' THEN 'আগের মজুদ ' || m.qty || 'টা' ELSE m.qty || 'টা বাদ' END, m.note);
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
    ELSIF TG_TABLE_NAME = 'production_deliveries' THEN
      PERFORM je_clear('production', OLD.id);
      PERFORM je_clear('production_sale', OLD.id);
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

-- ───────── পারমিশন: প্রোডাকশনের কাজ যারা লেখে, তারা কোটেশনও পায় ─────────
INSERT INTO function_codes (code, module, name_en, name_bn) VALUES
  ('production.quote', 'production', 'Production — cost estimate and quotation', 'প্রোডাকশন — খরচের হিসাব ও কোটেশন')
ON CONFLICT (code) DO UPDATE SET module = EXCLUDED.module, name_en = EXCLUDED.name_en, name_bn = EXCLUDED.name_bn;

INSERT INTO role_functions (role_id, function_code)
SELECT r.id, 'production.quote' FROM roles r
WHERE r.name = 'Administrator' OR EXISTS (SELECT 1 FROM role_functions f WHERE f.role_id = r.id AND f.function_code = 'production.work')
ON CONFLICT DO NOTHING;

-- যাচাই: tables_2 = 2, columns_4 = 4, item_1 = 1, difference_0 = 0 আসবে
SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name IN ('production_quotes', 'production_rate_sets')) AS tables_2,
       (SELECT count(*) FROM information_schema.columns WHERE table_schema = current_schema() AND ((table_name = 'production_orders' AND column_name IN ('customer_id', 'title', 'quote_id')) OR (table_name = 'production_deliveries' AND column_name = 'sale_id'))) AS columns_4,
       (SELECT count(*) FROM items WHERE sku = 'PRINT-JOB') AS item_1,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_0;
