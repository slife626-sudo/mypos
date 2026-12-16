-- ════════════════════════════════════════════════════════════════
--  বই প্রোডাকশন: অর্ডার, ধাপ, কাজ, খরচ, মধ্যবর্তী স্টক, গুদামে পাঠানো
--  Neon SQL Editor-এ একবার চালান। বারবার চালালেও সমস্যা নেই, আগের কোনো হিসাব বদলায় না।
-- ════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS production_orders (
  id serial PRIMARY KEY,
  doc_date date NOT NULL,
  item_id integer NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  barcode varchar(64),
  edition varchar(60),
  page_count integer NOT NULL DEFAULT 0,
  forma_pages integer NOT NULL DEFAULT 16,
  inner_qty integer NOT NULL DEFAULT 0,
  cover_qty integer NOT NULL DEFAULT 0,
  note text,
  status varchar(12) NOT NULL DEFAULT 'running',
  version integer NOT NULL DEFAULT 1,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT production_orders_status_chk CHECK (status IN ('running', 'done', 'cancelled'))
);
CREATE INDEX IF NOT EXISTS production_orders_item_idx ON production_orders (item_id);
CREATE INDEX IF NOT EXISTS production_orders_date_idx ON production_orders (doc_date);

-- lane: inner = ভিতর, cover = কভার, final = বাঁধাই
CREATE TABLE IF NOT EXISTS production_steps (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
  lane varchar(6) NOT NULL,
  seq integer NOT NULL,
  kind varchar(6) NOT NULL,
  name varchar(60) NOT NULL,
  CONSTRAINT production_steps_lane_chk CHECK (lane IN ('inner', 'cover', 'final')),
  CONSTRAINT production_steps_kind_chk CHECK (kind IN ('plate', 'print', 'work', 'bind'))
);
CREATE INDEX IF NOT EXISTS production_steps_order_idx ON production_steps (order_id);

-- কারিগরকে দেওয়া কাজ
CREATE TABLE IF NOT EXISTS production_jobs (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
  step_id integer NOT NULL REFERENCES production_steps(id) ON DELETE RESTRICT,
  doc_date date NOT NULL,
  supplier_id integer REFERENCES suppliers(id) ON DELETE RESTRICT,
  qty integer NOT NULL CHECK (qty > 0),
  note text,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS production_jobs_order_idx ON production_jobs (order_id);

-- কারিগরের কাছ থেকে ফেরত: কত ভালো, কত নষ্ট (কয়েক দফায় হতে পারে)
CREATE TABLE IF NOT EXISTS production_receipts (
  id serial PRIMARY KEY,
  job_id integer NOT NULL REFERENCES production_jobs(id) ON DELETE CASCADE,
  doc_date date NOT NULL,
  good integer NOT NULL DEFAULT 0 CHECK (good >= 0),
  waste integer NOT NULL DEFAULT 0 CHECK (waste >= 0),
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS production_receipts_job_idx ON production_receipts (job_id);

-- বিল / কাগজ / অন্যান্য খরচ। method: due = বাকি (সাপ্লায়ারের দেনা), নাহলে টাকা দেওয়ার মাধ্যম
CREATE TABLE IF NOT EXISTS production_costs (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
  step_id integer NOT NULL REFERENCES production_steps(id) ON DELETE RESTRICT,
  job_id integer REFERENCES production_jobs(id) ON DELETE CASCADE,
  kind varchar(6) NOT NULL DEFAULT 'work',
  doc_date date NOT NULL,
  supplier_id integer REFERENCES suppliers(id) ON DELETE RESTRICT,
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  method varchar(20) NOT NULL DEFAULT 'due',
  note text,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT production_costs_kind_chk CHECK (kind IN ('work', 'paper', 'other')),
  CONSTRAINT production_costs_due_chk CHECK (method <> 'due' OR supplier_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS production_costs_order_idx ON production_costs (order_id);
CREATE INDEX IF NOT EXISTS production_costs_supplier_idx ON production_costs (supplier_id);

-- তৈরি বই বিক্রয়ের গুদামে পাঠানো
CREATE TABLE IF NOT EXISTS production_deliveries (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
  doc_date date NOT NULL,
  warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  qty integer NOT NULL CHECK (qty > 0),
  unit_cost numeric(14, 2) NOT NULL,
  note text,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS production_deliveries_order_idx ON production_deliveries (order_id);

-- kind: carry = জমা মাল অন্য অর্ডারে নেওয়া, loss = জমা মাল নষ্ট/বাতিল, diff = বন্ধের সময় অবশিষ্ট খরচ
CREATE TABLE IF NOT EXISTS production_moves (
  id serial PRIMARY KEY,
  kind varchar(6) NOT NULL,
  order_id integer NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
  step_id integer REFERENCES production_steps(id) ON DELETE RESTRICT,
  to_order_id integer REFERENCES production_orders(id) ON DELETE RESTRICT,
  to_step_id integer REFERENCES production_steps(id) ON DELETE RESTRICT,
  doc_date date NOT NULL,
  qty integer NOT NULL DEFAULT 0 CHECK (qty >= 0),
  value numeric(14, 2) NOT NULL DEFAULT 0,
  note text,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT production_moves_kind_chk CHECK (kind IN ('carry', 'loss', 'diff')),
  CONSTRAINT production_moves_to_chk CHECK ((kind = 'carry') = (to_order_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS production_moves_order_idx ON production_moves (order_id);
CREATE INDEX IF NOT EXISTS production_moves_to_idx ON production_moves (to_order_id);

-- ───────── হিসাবের খাত: উৎপাদনাধীন মাল (সম্পদ) ─────────
INSERT INTO accounts (code, name, name_bn, type, is_cash, sys_key)
SELECT (SELECT c::text FROM generate_series(1210, 1299) c WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.code = c::text) ORDER BY c LIMIT 1),
       'Work in progress (production)', 'উৎপাদনাধীন মাল (প্রোডাকশন)', 'asset', false, 'wip'
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE sys_key = 'wip');

-- ───────── জার্নাল ─────────
-- খরচ: উৎপাদনাধীন মাল বাড়ে, সাপ্লায়ারের দেনা বাড়ে বা টাকা কমে
CREATE OR REPLACE FUNCTION post_production_cost(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c record; e integer;
BEGIN
  PERFORM je_clear('production_cost', p_id);
  SELECT * INTO c FROM production_costs WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  e := je_new(c.doc_date, 'production_cost', p_id,
    (SELECT concat_ws(' · ', 'PO-' || lpad(c.order_id::text, 6, '0'), coalesce(nullif(i.name_bn, ''), i.name),
            CASE s.lane WHEN 'inner' THEN 'ভিতর: ' WHEN 'cover' THEN 'কভার: ' ELSE '' END || s.name,
            CASE c.kind WHEN 'paper' THEN 'কাগজ' WHEN 'other' THEN 'অন্যান্য' END, c.note)
       FROM production_orders o JOIN items i ON i.id = o.item_id JOIN production_steps s ON s.id = c.step_id WHERE o.id = c.order_id));
  PERFORM je_line(e, acct('wip'), c.amount, NULL, NULL);
  IF c.supplier_id IS NOT NULL THEN
    PERFORM je_line(e, acct('ap'), -c.amount, 'supplier', c.supplier_id);
    IF c.method <> 'due' THEN PERFORM je_line(e, acct('ap'), c.amount, 'supplier', c.supplier_id); END IF;
  END IF;
  IF c.method <> 'due' THEN PERFORM je_line(e, pay_acct(c.method), -c.amount, NULL, NULL); END IF;
END $$;

-- গুদামে পাঠানো: বইয়ের স্টক বাড়ে, উৎপাদনাধীন মাল কমে
CREATE OR REPLACE FUNCTION post_production(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE d record; e integer; v numeric;
BEGIN
  PERFORM je_clear('production', p_id);
  SELECT * INTO d FROM production_deliveries WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT round(coalesce(sum(qty * unit_cost), 0), 2) INTO v FROM stock_movements WHERE ref_type = 'production' AND ref_id = p_id;
  IF v = 0 THEN RETURN; END IF;
  e := je_new(d.doc_date, 'production', p_id,
    (SELECT concat_ws(' · ', 'PO-' || lpad(d.order_id::text, 6, '0'), coalesce(nullif(i.name_bn, ''), i.name), d.qty || ' কপি গুদামে')
       FROM production_orders o JOIN items i ON i.id = o.item_id WHERE o.id = d.order_id));
  PERFORM je_line(e, acct('inventory'), v, NULL, NULL);
  PERFORM je_line(e, acct('wip'), -v, NULL, NULL);
END $$;

-- নষ্ট মাল / বন্ধের সময়ের অবশিষ্ট খরচ: স্টক সমন্বয় (ক্ষতি) খাতে। অন্য অর্ডারে নেওয়ায় জার্নাল লাগে না।
CREATE OR REPLACE FUNCTION post_production_move(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE m record; e integer;
BEGIN
  PERFORM je_clear('production_loss', p_id);
  SELECT * INTO m FROM production_moves WHERE id = p_id;
  IF NOT FOUND OR m.kind = 'carry' OR m.value = 0 THEN RETURN; END IF;
  e := je_new(m.doc_date, 'production_loss', p_id,
    (SELECT concat_ws(' · ', 'PO-' || lpad(m.order_id::text, 6, '0'), coalesce(nullif(i.name_bn, ''), i.name),
            CASE WHEN m.kind = 'diff' THEN 'বন্ধের সময় অবশিষ্ট খরচ' ELSE m.qty || 'টা বাদ' END, m.note)
       FROM production_orders o JOIN items i ON i.id = o.item_id WHERE o.id = m.order_id));
  PERFORM je_line(e, acct('inv_adjust'), m.value, NULL, NULL);
  PERFORM je_line(e, acct('wip'), -m.value, NULL, NULL);
END $$;

CREATE OR REPLACE FUNCTION trg_production() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM je_clear(CASE TG_TABLE_NAME WHEN 'production_costs' THEN 'production_cost' WHEN 'production_deliveries' THEN 'production' ELSE 'production_loss' END, OLD.id);
  ELSIF TG_TABLE_NAME = 'production_costs' THEN PERFORM post_production_cost(NEW.id);
  ELSIF TG_TABLE_NAME = 'production_deliveries' THEN PERFORM post_production(NEW.id);
  ELSE PERFORM post_production_move(NEW.id);
  END IF;
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['production_costs', 'production_deliveries', 'production_moves'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_post_trg', t);
    EXECUTE format('CREATE CONSTRAINT TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_production()', t || '_post_trg', t);
  END LOOP;
END $$;

-- দুজন একসাথে একই অর্ডারে লিখলে দ্বিতীয়জনেরটা আটকায় (মাল দুবার দেওয়া ঠেকাতে)
CREATE OR REPLACE FUNCTION production_lock(p_id integer, p_version integer) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE production_orders SET version = version + 1, updated_at = now() WHERE id = p_id AND version = p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'production_version'; END IF;
END $$;

-- ───────── পারমিশন ─────────
INSERT INTO function_codes (code, module, name_en, name_bn) VALUES
  ('production.view', 'production', 'Production — view', 'প্রোডাকশন — দেখা'),
  ('production.work', 'production', 'Production — orders, jobs and bills', 'প্রোডাকশন — অর্ডার, কাজ ও বিল লেখা'),
  ('production.send', 'production', 'Production — send books to warehouse', 'প্রোডাকশন — বই গুদামে পাঠানো'),
  ('production.delete', 'production', 'Production — delete entries / close orders', 'প্রোডাকশন — লেখা মোছা ও অর্ডার বন্ধ')
ON CONFLICT (code) DO UPDATE SET module = EXCLUDED.module, name_en = EXCLUDED.name_en, name_bn = EXCLUDED.name_bn;

INSERT INTO role_functions (role_id, function_code)
SELECT r.id, f.code FROM roles r CROSS JOIN function_codes f WHERE r.name = 'Administrator' AND f.module = 'production'
ON CONFLICT DO NOTHING;

-- যাচাই: টেবিল ৭, খাত ১, পারমিশন ৪, পার্থক্য ০ আসবে
SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name LIKE 'production\_%') AS tables_7,
       (SELECT count(*) FROM accounts WHERE sys_key = 'wip') AS account_1,
       (SELECT count(*) FROM function_codes WHERE module = 'production') AS codes_4,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_0;
