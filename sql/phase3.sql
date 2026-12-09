-- MY ERP — ধাপ ৩: হিসাব (চার্ট অফ অ্যাকাউন্টস, ডাবল-এন্ট্রি জার্নাল, ভাউচার)
-- Neon SQL Editor-এ পুরোটা পেস্ট করে Run চাপুন। দুবার চালালেও সমস্যা নেই।
--
-- নকশা: প্রতিটা ডকুমেন্ট (বিক্রয়, ফেরত, ক্রয়, স্টক সমন্বয়, ভাউচার, পার্টির প্রারম্ভিক ব্যালান্স)
-- সেভ হলে ডাটাবেস নিজেই (deferred trigger) জার্নাল এন্ট্রি তৈরি/হালনাগাদ করে — একই ট্রানজেকশনে।
-- ফলে অ্যাপের কোডে আলাদা করে হিসাব লেখার দরকার নেই, আর ডকুমেন্ট ও হিসাব কখনো আলাদা হয় না।

-- ───────── টেবিল ─────────
CREATE TABLE IF NOT EXISTS "accounts" (
  "id" serial PRIMARY KEY NOT NULL,
  "code" varchar(20) NOT NULL,
  "name" varchar(150) NOT NULL,
  "name_bn" varchar(150),
  "type" varchar(10) NOT NULL,
  "is_cash" boolean DEFAULT false NOT NULL,
  "sys_key" varchar(20),
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "accounts_type_chk" CHECK ("type" IN ('asset', 'liability', 'equity', 'income', 'expense'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_code_uq" ON "accounts" ("code");
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_sys_key_uq" ON "accounts" ("sys_key");

CREATE TABLE IF NOT EXISTS "journal_entries" (
  "id" serial PRIMARY KEY NOT NULL,
  "doc_date" date NOT NULL,
  "ref_type" varchar(30) NOT NULL,
  "ref_id" integer NOT NULL,
  "memo" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "journal_entries_ref_idx" ON "journal_entries" ("ref_type", "ref_id");
CREATE INDEX IF NOT EXISTS "journal_entries_date_idx" ON "journal_entries" ("doc_date");

CREATE TABLE IF NOT EXISTS "journal_lines" (
  "id" serial PRIMARY KEY NOT NULL,
  "entry_id" integer NOT NULL,
  "account_id" integer NOT NULL,
  "debit" numeric(14, 2) DEFAULT '0' NOT NULL,
  "credit" numeric(14, 2) DEFAULT '0' NOT NULL,
  "party_type" varchar(10),
  "party_id" integer,
  CONSTRAINT "journal_lines_entry_id_journal_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "journal_entries"("id") ON DELETE cascade,
  CONSTRAINT "journal_lines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "journal_lines_entry_idx" ON "journal_lines" ("entry_id");
CREATE INDEX IF NOT EXISTS "journal_lines_account_idx" ON "journal_lines" ("account_id");
CREATE INDEX IF NOT EXISTS "journal_lines_party_idx" ON "journal_lines" ("party_type", "party_id");

-- আদায় / পরিশোধ / খরচ / আয় / ক্যাশ-ব্যাংক ট্রান্সফার
CREATE TABLE IF NOT EXISTS "vouchers" (
  "id" serial PRIMARY KEY NOT NULL,
  "doc_date" date NOT NULL,
  "kind" varchar(10) NOT NULL,
  "account_id" integer NOT NULL,
  "counter_account_id" integer,
  "party_type" varchar(10),
  "party_id" integer,
  "amount" numeric(14, 2) NOT NULL,
  "note" text,
  "status" varchar(10) DEFAULT 'posted' NOT NULL,
  "created_by" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "vouchers_kind_chk" CHECK ("kind" IN ('receive', 'payment', 'expense', 'income', 'transfer')),
  CONSTRAINT "vouchers_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "vouchers_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE restrict,
  CONSTRAINT "vouchers_counter_account_id_accounts_id_fk" FOREIGN KEY ("counter_account_id") REFERENCES "accounts"("id") ON DELETE restrict,
  CONSTRAINT "vouchers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null
);
CREATE INDEX IF NOT EXISTS "vouchers_date_idx" ON "vouchers" ("doc_date");
CREATE INDEX IF NOT EXISTS "vouchers_kind_idx" ON "vouchers" ("kind");
CREATE INDEX IF NOT EXISTS "vouchers_party_idx" ON "vouchers" ("party_type", "party_id");

-- স্টক সমন্বয়ের ধরন: ওপেনিং স্টক (মূলধনে যায়) নাকি সাধারণ সমন্বয় (লাভ/ক্ষতিতে যায়)
ALTER TABLE "stock_adjustments" ADD COLUMN IF NOT EXISTS "kind" varchar(10) DEFAULT 'adjust' NOT NULL;

-- ───────── ডিফল্ট চার্ট অফ অ্যাকাউন্টস ─────────
INSERT INTO "accounts" ("code", "name", "name_bn", "type", "is_cash", "sys_key") VALUES
  ('1000', 'Cash in hand', 'নগদ ক্যাশ', 'asset', true, 'cash'),
  ('1010', 'bKash', 'বিকাশ', 'asset', true, 'bkash'),
  ('1011', 'Nagad', 'নগদ (মোবাইল)', 'asset', true, 'nagad'),
  ('1020', 'Bank', 'ব্যাংক', 'asset', true, 'bank'),
  ('1100', 'Accounts receivable', 'কাস্টমারের কাছে পাওনা', 'asset', false, 'ar'),
  ('1200', 'Inventory', 'মালামাল (স্টক)', 'asset', false, 'inventory'),
  ('2000', 'Accounts payable', 'সাপ্লায়ারকে দেনা', 'liability', false, 'ap'),
  ('3000', 'Owner''s capital', 'মালিকের মূলধন', 'equity', false, 'capital'),
  ('3100', 'Opening balance equity', 'প্রারম্ভিক ব্যালান্স', 'equity', false, 'opening'),
  ('4000', 'Sales', 'বিক্রয়', 'income', false, 'sales'),
  ('4010', 'Sales returns', 'বিক্রয় ফেরত', 'income', false, 'sales_return'),
  ('4100', 'Other income', 'অন্যান্য আয়', 'income', false, 'other_income'),
  ('5000', 'Cost of goods sold', 'বিক্রিত মালের ক্রয়মূল্য', 'expense', false, 'cogs'),
  ('5100', 'Stock adjustment (loss/gain)', 'স্টক সমন্বয় (ক্ষতি/লাভ)', 'expense', false, 'inv_adjust'),
  ('5200', 'Purchase adjustment', 'ক্রয় সমন্বয়', 'expense', false, 'purchase_adjust'),
  ('6000', 'Rent', 'ভাড়া', 'expense', false, NULL),
  ('6010', 'Salary & wages', 'বেতন-ভাতা', 'expense', false, NULL),
  ('6020', 'Utilities', 'বিদ্যুৎ, পানি, ইন্টারনেট', 'expense', false, NULL),
  ('6030', 'Delivery & transport', 'ডেলিভারি ও পরিবহন', 'expense', false, NULL),
  ('6040', 'Office expenses', 'অফিস খরচ', 'expense', false, NULL),
  ('6050', 'Mobile banking charge', 'বিকাশ/নগদ চার্জ', 'expense', false, NULL),
  ('6090', 'Miscellaneous expense', 'বিবিধ খরচ', 'expense', false, NULL)
ON CONFLICT ("code") DO NOTHING;

-- ───────── পোস্টিং ফাংশন ─────────
CREATE OR REPLACE FUNCTION acct(p_key text) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT id FROM accounts WHERE sys_key = p_key
$$;

CREATE OR REPLACE FUNCTION pay_acct(p_method text) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT acct(CASE p_method WHEN 'bkash' THEN 'bkash' WHEN 'nagad' THEN 'nagad'
                            WHEN 'bank' THEN 'bank' WHEN 'card' THEN 'bank' ELSE 'cash' END)
$$;

CREATE OR REPLACE FUNCTION je_clear(p_type text, p_id integer) RETURNS void LANGUAGE sql AS $$
  DELETE FROM journal_entries WHERE ref_type = p_type AND ref_id = p_id
$$;

CREATE OR REPLACE FUNCTION je_new(p_date date, p_type text, p_id integer, p_memo text) RETURNS integer LANGUAGE sql AS $$
  INSERT INTO journal_entries (doc_date, ref_type, ref_id, memo) VALUES (p_date, p_type, p_id, p_memo) RETURNING id
$$;

-- p_amt ধনাত্মক = ডেবিট, ঋণাত্মক = ক্রেডিট
CREATE OR REPLACE FUNCTION je_line(p_entry integer, p_acct integer, p_amt numeric, p_pt text, p_pid integer)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_amt IS NULL OR round(p_amt, 2) = 0 THEN RETURN; END IF;
  IF p_acct IS NULL THEN RAISE EXCEPTION 'journal: account not found'; END IF;
  INSERT INTO journal_lines (entry_id, account_id, debit, credit, party_type, party_id)
  VALUES (p_entry, p_acct, greatest(round(p_amt, 2), 0), greatest(-round(p_amt, 2), 0),
          CASE WHEN p_pid IS NULL THEN NULL ELSE p_pt END, p_pid);
END $$;

-- বিক্রয়: পাওনা/বিক্রয়, বিক্রিত মালের খরচ/স্টক, পরিশোধ
CREATE OR REPLACE FUNCTION post_sale(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE s record; e integer; v_cost numeric;
BEGIN
  PERFORM je_clear('sale', p_id);
  SELECT * INTO s FROM sales WHERE id = p_id;
  IF NOT FOUND OR s.status <> 'posted' THEN RETURN; END IF;
  SELECT coalesce(sum(-qty * unit_cost), 0) INTO v_cost FROM stock_movements WHERE ref_type = 'sale' AND ref_id = p_id;
  e := je_new(s.doc_date, 'sale', p_id, NULL);
  PERFORM je_line(e, acct('ar'), s.total, 'customer', s.customer_id);
  PERFORM je_line(e, acct('sales'), -s.total, NULL, NULL);
  PERFORM je_line(e, acct('cogs'), v_cost, NULL, NULL);
  PERFORM je_line(e, acct('inventory'), -v_cost, NULL, NULL);
  PERFORM je_line(e, pay_acct(s.payment_method), s.paid, NULL, NULL);
  PERFORM je_line(e, acct('ar'), -s.paid, 'customer', s.customer_id);
END $$;

CREATE OR REPLACE FUNCTION post_sale_return(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; s record; e integer; v_cost numeric;
BEGIN
  PERFORM je_clear('sale_return', p_id);
  SELECT * INTO r FROM sale_returns WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO s FROM sales WHERE id = r.sale_id;
  SELECT coalesce(sum(qty * unit_cost), 0) INTO v_cost FROM stock_movements WHERE ref_type = 'sale_return' AND ref_id = p_id;
  e := je_new(r.doc_date, 'sale_return', p_id, NULL);
  PERFORM je_line(e, acct('sales_return'), r.total, NULL, NULL);
  PERFORM je_line(e, acct('ar'), -r.total, 'customer', s.customer_id);
  PERFORM je_line(e, acct('inventory'), v_cost, NULL, NULL);
  PERFORM je_line(e, acct('cogs'), -v_cost, NULL, NULL);
  PERFORM je_line(e, acct('ar'), r.refunded, 'customer', s.customer_id);
  PERFORM je_line(e, pay_acct(s.payment_method), -r.refunded, NULL, NULL);
END $$;

-- ক্রয়: স্টক (আসল খরচে) / দেনা; সার্ভিস বা রাউন্ডিংয়ের পার্থক্য ক্রয় সমন্বয়ে
CREATE OR REPLACE FUNCTION post_purchase(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE p record; e integer; v_inv numeric;
BEGIN
  PERFORM je_clear('purchase', p_id);
  SELECT * INTO p FROM purchases WHERE id = p_id;
  IF NOT FOUND OR p.status <> 'posted' THEN RETURN; END IF;
  SELECT round(coalesce(sum(qty * unit_cost), 0), 2) INTO v_inv FROM stock_movements WHERE ref_type = 'purchase' AND ref_id = p_id;
  e := je_new(p.doc_date, 'purchase', p_id, NULL);
  PERFORM je_line(e, acct('inventory'), v_inv, NULL, NULL);
  PERFORM je_line(e, acct('purchase_adjust'), p.total - v_inv, NULL, NULL);
  PERFORM je_line(e, acct('ap'), -p.total, 'supplier', p.supplier_id);
  PERFORM je_line(e, acct('ap'), p.paid, 'supplier', p.supplier_id);
  PERFORM je_line(e, pay_acct(p.payment_method), -p.paid, NULL, NULL);
END $$;

CREATE OR REPLACE FUNCTION post_purchase_return(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE r record; p record; e integer; v_inv numeric;
BEGIN
  PERFORM je_clear('purchase_return', p_id);
  SELECT * INTO r FROM purchase_returns WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO p FROM purchases WHERE id = r.purchase_id;
  SELECT round(coalesce(sum(-qty * unit_cost), 0), 2) INTO v_inv FROM stock_movements WHERE ref_type = 'purchase_return' AND ref_id = p_id;
  e := je_new(r.doc_date, 'purchase_return', p_id, NULL);
  PERFORM je_line(e, acct('ap'), r.total, 'supplier', p.supplier_id);
  PERFORM je_line(e, acct('inventory'), -v_inv, NULL, NULL);
  PERFORM je_line(e, acct('purchase_adjust'), -(r.total - v_inv), NULL, NULL);
  PERFORM je_line(e, pay_acct(p.payment_method), r.refunded, NULL, NULL);
  PERFORM je_line(e, acct('ap'), -r.refunded, 'supplier', p.supplier_id);
END $$;

-- স্টক সমন্বয়: ওপেনিং স্টক → প্রারম্ভিক ব্যালান্স; বাকিগুলো → স্টক সমন্বয় (ক্ষতি/লাভ)
CREATE OR REPLACE FUNCTION post_adjustment(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE a record; e integer; v numeric;
BEGIN
  PERFORM je_clear('adjust', p_id);
  SELECT * INTO a FROM stock_adjustments WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT round(coalesce(sum(qty * unit_cost), 0), 2) INTO v FROM stock_movements WHERE ref_type = 'adjust' AND ref_id = p_id;
  IF v = 0 THEN RETURN; END IF;
  e := je_new(a.doc_date, 'adjust', p_id, NULL);
  PERFORM je_line(e, acct('inventory'), v, NULL, NULL);
  PERFORM je_line(e, CASE WHEN a.kind = 'opening' THEN acct('opening') ELSE acct('inv_adjust') END, -v, NULL, NULL);
END $$;

CREATE OR REPLACE FUNCTION post_voucher(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v record; e integer;
BEGIN
  PERFORM je_clear('voucher', p_id);
  SELECT * INTO v FROM vouchers WHERE id = p_id;
  IF NOT FOUND OR v.status <> 'posted' THEN RETURN; END IF;
  e := je_new(v.doc_date, 'voucher', p_id, v.note);
  IF v.kind = 'receive' THEN          -- কাস্টমার থেকে আদায়
    PERFORM je_line(e, v.account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, acct('ar'), -v.amount, 'customer', v.party_id);
  ELSIF v.kind = 'payment' THEN       -- সাপ্লায়ারকে পরিশোধ
    PERFORM je_line(e, acct('ap'), v.amount, 'supplier', v.party_id);
    PERFORM je_line(e, v.account_id, -v.amount, NULL, NULL);
  ELSIF v.kind = 'expense' THEN
    PERFORM je_line(e, v.counter_account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, v.account_id, -v.amount, NULL, NULL);
  ELSIF v.kind = 'income' THEN
    PERFORM je_line(e, v.account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, v.counter_account_id, -v.amount, NULL, NULL);
  ELSIF v.kind = 'transfer' THEN      -- ক্যাশ/ব্যাংকের মধ্যে: account → counter
    PERFORM je_line(e, v.counter_account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, v.account_id, -v.amount, NULL, NULL);
  END IF;
END $$;

-- কাস্টমার/সাপ্লায়ারের প্রারম্ভিক বকেয়া/পাওনা
CREATE OR REPLACE FUNCTION post_party_opening(p_type text, p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v numeric; e integer;
BEGIN
  PERFORM je_clear('opening_' || p_type, p_id);
  IF p_type = 'customer' THEN SELECT opening_balance INTO v FROM customers WHERE id = p_id;
  ELSE SELECT opening_balance INTO v FROM suppliers WHERE id = p_id; END IF;
  IF v IS NULL OR v = 0 THEN RETURN; END IF;
  e := je_new(DATE '2000-01-01', 'opening_' || p_type, p_id, 'Opening balance');
  IF p_type = 'customer' THEN
    PERFORM je_line(e, acct('ar'), v, 'customer', p_id);
    PERFORM je_line(e, acct('opening'), -v, NULL, NULL);
  ELSE
    PERFORM je_line(e, acct('opening'), v, NULL, NULL);
    PERFORM je_line(e, acct('ap'), -v, 'supplier', p_id);
  END IF;
END $$;

-- ───────── ট্রিগার (ট্রানজেকশন শেষে চলে, তাই লাইন ও স্টক মুভমেন্ট লেখা হয়ে যাওয়ার পর) ─────────
CREATE OR REPLACE FUNCTION trg_post_doc() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'sales' THEN PERFORM post_sale(NEW.id);
    WHEN 'sale_returns' THEN PERFORM post_sale_return(NEW.id);
    WHEN 'purchases' THEN PERFORM post_purchase(NEW.id);
    WHEN 'purchase_returns' THEN PERFORM post_purchase_return(NEW.id);
    WHEN 'stock_adjustments' THEN PERFORM post_adjustment(NEW.id);
    WHEN 'vouchers' THEN PERFORM post_voucher(NEW.id);
    WHEN 'customers' THEN PERFORM post_party_opening('customer', NEW.id);
    WHEN 'suppliers' THEN PERFORM post_party_opening('supplier', NEW.id);
  END CASE;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION trg_clear_party() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM je_clear(CASE TG_TABLE_NAME WHEN 'customers' THEN 'opening_customer' ELSE 'opening_supplier' END, OLD.id);
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sales', 'sale_returns', 'purchases', 'purchase_returns', 'stock_adjustments', 'vouchers', 'customers', 'suppliers'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_post_trg', t);
    EXECUTE format('CREATE CONSTRAINT TRIGGER %I AFTER INSERT OR UPDATE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_post_doc()', t || '_post_trg', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['customers', 'suppliers'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_clear_trg', t);
    EXECUTE format('CREATE TRIGGER %I AFTER DELETE ON %I FOR EACH ROW EXECUTE FUNCTION trg_clear_party()', t || '_clear_trg', t);
  END LOOP;
END $$;

-- ───────── আগের সব ডকুমেন্টের হিসাব তৈরি ─────────
SELECT count(post_sale(id)) FROM sales;
SELECT count(post_sale_return(id)) FROM sale_returns;
SELECT count(post_purchase(id)) FROM purchases;
SELECT count(post_purchase_return(id)) FROM purchase_returns;
SELECT count(post_adjustment(id)) FROM stock_adjustments;
SELECT count(post_voucher(id)) FROM vouchers;
SELECT count(post_party_opening('customer', id)) FROM customers;
SELECT count(post_party_opening('supplier', id)) FROM suppliers;

-- ───────── নতুন পারমিশন ─────────
INSERT INTO "function_codes" ("code", "module", "name_en", "name_bn") VALUES
  ('accounts.view', 'accounting', 'Chart of accounts — view', 'হিসাবের খাত — দেখা'),
  ('accounts.edit', 'accounting', 'Chart of accounts — add/edit/delete', 'হিসাবের খাত — যোগ/এডিট/ডিলিট'),
  ('vouchers.view', 'accounting', 'Receipts, payments, expenses — view', 'আদায়, পরিশোধ, খরচ — দেখা'),
  ('vouchers.create', 'accounting', 'Receipts, payments, expenses — add', 'আদায়, পরিশোধ, খরচ — নতুন যোগ'),
  ('vouchers.void', 'accounting', 'Vouchers — void', 'ভাউচার বাতিল'),
  ('reports.view', 'report', 'Reports (ledger, P&L, balance sheet…)', 'রিপোর্ট (লেজার, লাভ-ক্ষতি, ব্যালান্স শিট…)')
ON CONFLICT ("code") DO UPDATE SET "module" = EXCLUDED."module", "name_en" = EXCLUDED."name_en", "name_bn" = EXCLUDED."name_bn";

INSERT INTO "role_functions" ("role_id", "function_code")
SELECT r."id", f."code" FROM "roles" r CROSS JOIN "function_codes" f WHERE r."name" = 'Administrator'
ON CONFLICT DO NOTHING;

-- যাচাই: মোট ডেবিট = মোট ক্রেডিট হতে হবে
SELECT 'ধাপ ৩ সম্পন্ন' AS status,
       (SELECT count(*) FROM journal_entries) AS entries,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_should_be_0;
