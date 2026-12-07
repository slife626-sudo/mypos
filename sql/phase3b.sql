-- MY ERP — ধাপ ৩খ: ম্যানুয়াল জার্নাল, শুরুর ব্যালান্স, ঋণ, রাইট-অফ, কিস্তি
-- Neon SQL Editor-এ পুরোটা পেস্ট করে Run চাপুন। দুবার চালালেও সমস্যা নেই। (আগে phase3.sql চালানো থাকতে হবে)

-- ───────── নতুন খাত ─────────
INSERT INTO "accounts" ("code", "name", "name_bn", "type", "is_cash", "sys_key") VALUES
  ('1300', 'Loans & advances given', 'প্রদত্ত ঋণ ও অগ্রিম', 'asset', false, 'loan_given'),
  ('2100', 'Loans taken', 'গৃহীত ঋণ', 'liability', false, 'loan_taken'),
  ('6100', 'Bad debt (write-off)', 'অনাদায়ী পাওনা (রাইট-অফ)', 'expense', false, 'bad_debt')
ON CONFLICT ("code") DO NOTHING;

-- ───────── ভাউচারের নতুন ধরন ─────────
ALTER TABLE "vouchers" ALTER COLUMN "account_id" DROP NOT NULL;
ALTER TABLE "vouchers" ADD COLUMN IF NOT EXISTS "installment_due_id" integer;
ALTER TABLE "vouchers" DROP CONSTRAINT IF EXISTS "vouchers_kind_chk";
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_kind_chk" CHECK ("kind" IN
  ('receive', 'payment', 'expense', 'income', 'transfer', 'writeoff', 'loan_take', 'loan_repay', 'loan_give', 'loan_collect'));
ALTER TABLE "vouchers" DROP CONSTRAINT IF EXISTS "vouchers_account_chk";
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_account_chk" CHECK ("kind" = 'writeoff' OR "account_id" IS NOT NULL);

-- ───────── কিস্তি ─────────
CREATE TABLE IF NOT EXISTS "installment_plans" (
  "id" serial PRIMARY KEY NOT NULL,
  "customer_id" integer NOT NULL,
  "sale_id" integer,
  "total" numeric(14, 2) NOT NULL,
  "count" integer NOT NULL,
  "first_due" date NOT NULL,
  "interval" varchar(10) DEFAULT 'monthly' NOT NULL,
  "note" text,
  "status" varchar(10) DEFAULT 'active' NOT NULL,
  "created_by" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "installment_plans_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE restrict,
  CONSTRAINT "installment_plans_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE set null,
  CONSTRAINT "installment_plans_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null,
  CONSTRAINT "installment_plans_count_chk" CHECK ("count" BETWEEN 1 AND 120)
);
CREATE INDEX IF NOT EXISTS "installment_plans_customer_idx" ON "installment_plans" ("customer_id");

CREATE TABLE IF NOT EXISTS "installment_dues" (
  "id" serial PRIMARY KEY NOT NULL,
  "plan_id" integer NOT NULL,
  "seq" integer NOT NULL,
  "due_date" date NOT NULL,
  "amount" numeric(14, 2) NOT NULL,
  CONSTRAINT "installment_dues_plan_id_installment_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "installment_plans"("id") ON DELETE cascade
);
CREATE INDEX IF NOT EXISTS "installment_dues_plan_idx" ON "installment_dues" ("plan_id");
CREATE INDEX IF NOT EXISTS "installment_dues_date_idx" ON "installment_dues" ("due_date");

DO $$ BEGIN
  ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_installment_due_id_installment_dues_id_fk"
    FOREIGN KEY ("installment_due_id") REFERENCES "installment_dues"("id") ON DELETE set null;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "vouchers_installment_idx" ON "vouchers" ("installment_due_id");

-- ───────── ম্যানুয়াল জার্নাল ─────────
CREATE TABLE IF NOT EXISTS "manual_journals" (
  "id" serial PRIMARY KEY NOT NULL,
  "doc_date" date NOT NULL,
  "memo" text,
  "status" varchar(10) DEFAULT 'posted' NOT NULL,
  "created_by" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "manual_journals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null
);
CREATE INDEX IF NOT EXISTS "manual_journals_date_idx" ON "manual_journals" ("doc_date");

CREATE TABLE IF NOT EXISTS "manual_journal_lines" (
  "id" serial PRIMARY KEY NOT NULL,
  "journal_id" integer NOT NULL,
  "account_id" integer NOT NULL,
  "debit" numeric(14, 2) DEFAULT '0' NOT NULL,
  "credit" numeric(14, 2) DEFAULT '0' NOT NULL,
  "party_type" varchar(10),
  "party_id" integer,
  "note" varchar(300),
  CONSTRAINT "manual_journal_lines_journal_id_manual_journals_id_fk" FOREIGN KEY ("journal_id") REFERENCES "manual_journals"("id") ON DELETE cascade,
  CONSTRAINT "manual_journal_lines_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE restrict,
  CONSTRAINT "manual_journal_lines_amount_chk" CHECK ("debit" >= 0 AND "credit" >= 0 AND ("debit" = 0) <> ("credit" = 0))
);
CREATE INDEX IF NOT EXISTS "manual_journal_lines_journal_idx" ON "manual_journal_lines" ("journal_id");

-- ───────── পোস্টিং ─────────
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
  ELSIF v.kind = 'writeoff' THEN          -- আদায় হবে না এমন বাকি খরচে
    PERFORM je_line(e, acct('bad_debt'), v.amount, NULL, NULL);
    PERFORM je_line(e, acct('ar'), -v.amount, 'customer', v.party_id);
  ELSIF v.kind IN ('expense', 'loan_repay', 'loan_give', 'transfer') THEN
    -- খাতে ডেবিট, নগদ/ব্যাংক থেকে ক্রেডিট (ট্রান্সফারে: যেখানে ← যেখান থেকে)
    PERFORM je_line(e, v.counter_account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, v.account_id, -v.amount, NULL, NULL);
  ELSIF v.kind IN ('income', 'loan_take', 'loan_collect') THEN
    -- নগদ/ব্যাংকে ডেবিট, খাতে ক্রেডিট
    PERFORM je_line(e, v.account_id, v.amount, NULL, NULL);
    PERFORM je_line(e, v.counter_account_id, -v.amount, NULL, NULL);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION post_manual(p_id integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE j record; e integer; r record; d numeric; c numeric;
BEGIN
  PERFORM je_clear('manual', p_id);
  SELECT * INTO j FROM manual_journals WHERE id = p_id;
  IF NOT FOUND OR j.status <> 'posted' THEN RETURN; END IF;
  SELECT coalesce(sum(debit), 0), coalesce(sum(credit), 0) INTO d, c FROM manual_journal_lines WHERE journal_id = p_id;
  IF d <> c THEN RAISE EXCEPTION 'manual journal % is not balanced (% vs %)', p_id, d, c; END IF;
  e := je_new(j.doc_date, 'manual', p_id, j.memo);
  FOR r IN SELECT * FROM manual_journal_lines WHERE journal_id = p_id ORDER BY id LOOP
    PERFORM je_line(e, r.account_id, r.debit - r.credit, r.party_type, r.party_id);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION trg_post_doc() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'sales' THEN PERFORM post_sale(NEW.id);
    WHEN 'sale_returns' THEN PERFORM post_sale_return(NEW.id);
    WHEN 'purchases' THEN PERFORM post_purchase(NEW.id);
    WHEN 'purchase_returns' THEN PERFORM post_purchase_return(NEW.id);
    WHEN 'stock_adjustments' THEN PERFORM post_adjustment(NEW.id);
    WHEN 'vouchers' THEN PERFORM post_voucher(NEW.id);
    WHEN 'manual_journals' THEN PERFORM post_manual(NEW.id);
    WHEN 'customers' THEN PERFORM post_party_opening('customer', NEW.id);
    WHEN 'suppliers' THEN PERFORM post_party_opening('supplier', NEW.id);
  END CASE;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS "manual_journals_post_trg" ON "manual_journals";
CREATE CONSTRAINT TRIGGER "manual_journals_post_trg" AFTER INSERT OR UPDATE ON "manual_journals"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_post_doc();

SELECT count(post_voucher(id)) FROM vouchers;
SELECT count(post_manual(id)) FROM manual_journals;

-- ───────── নতুন পারমিশন ─────────
INSERT INTO "function_codes" ("code", "module", "name_en", "name_bn") VALUES
  ('journals.manage', 'accounting', 'Manual journal / opening balances', 'ম্যানুয়াল জার্নাল / শুরুর ব্যালান্স'),
  ('installments.view', 'accounting', 'Installments — view', 'কিস্তি — দেখা'),
  ('installments.manage', 'accounting', 'Installments — create / close', 'কিস্তি — তৈরি / বন্ধ')
ON CONFLICT ("code") DO UPDATE SET "module" = EXCLUDED."module", "name_en" = EXCLUDED."name_en", "name_bn" = EXCLUDED."name_bn";

INSERT INTO "role_functions" ("role_id", "function_code")
SELECT r."id", f."code" FROM "roles" r CROSS JOIN "function_codes" f WHERE r."name" = 'Administrator'
ON CONFLICT DO NOTHING;

SELECT 'ধাপ ৩খ সম্পন্ন' AS status,
       (SELECT coalesce(sum(debit), 0) - coalesce(sum(credit), 0) FROM journal_lines) AS difference_should_be_0;
