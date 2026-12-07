-- WIL ERP — ধাপ ২: ক্রয়, বিক্রয়, রিটার্ন, ইনভেন্টরি
-- Neon SQL Editor-এ পুরোটা পেস্ট করে Run চাপুন। দুবার চালালেও সমস্যা নেই।

CREATE TABLE IF NOT EXISTS "stock_movements" (
  "id" serial PRIMARY KEY NOT NULL,
  "item_id" integer NOT NULL,
  "warehouse_id" integer NOT NULL,
  "qty" numeric(12, 3) NOT NULL,
  "unit_cost" numeric(14, 2) DEFAULT '0' NOT NULL,
  "ref_type" varchar(20) NOT NULL,
  "ref_id" integer NOT NULL,
  "doc_date" date NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "stock_movements_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE restrict,
  CONSTRAINT "stock_movements_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "stock_movements_item_wh_idx" ON "stock_movements" ("item_id", "warehouse_id");
CREATE INDEX IF NOT EXISTS "stock_movements_ref_idx" ON "stock_movements" ("ref_type", "ref_id");
CREATE INDEX IF NOT EXISTS "stock_movements_wh_idx" ON "stock_movements" ("warehouse_id");

CREATE TABLE IF NOT EXISTS "sales" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_no" varchar(50),
  "doc_date" date NOT NULL,
  "warehouse_id" integer NOT NULL,
  "note" text,
  "created_by" integer,
  "customer_id" integer,
  "subtotal" numeric(14, 2) DEFAULT '0' NOT NULL,
  "discount" numeric(14, 2) DEFAULT '0' NOT NULL,
  "total" numeric(14, 2) DEFAULT '0' NOT NULL,
  "paid" numeric(14, 2) DEFAULT '0' NOT NULL,
  "payment_method" varchar(20) DEFAULT 'cash' NOT NULL,
  "status" varchar(10) DEFAULT 'posted' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sales_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE restrict,
  CONSTRAINT "sales_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null,
  CONSTRAINT "sales_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "sales_date_idx" ON "sales" ("doc_date");
CREATE INDEX IF NOT EXISTS "sales_customer_idx" ON "sales" ("customer_id");
CREATE INDEX IF NOT EXISTS "sales_legacy_idx" ON "sales" ("legacy_no");

CREATE TABLE IF NOT EXISTS "sale_lines" (
  "id" serial PRIMARY KEY NOT NULL,
  "sale_id" integer NOT NULL,
  "item_id" integer NOT NULL,
  "qty" numeric(12, 3) NOT NULL,
  "unit_price" numeric(14, 2) DEFAULT '0' NOT NULL,
  "discount" numeric(14, 2) DEFAULT '0' NOT NULL,
  "line_total" numeric(14, 2) DEFAULT '0' NOT NULL,
  "unit_cost" numeric(14, 2) DEFAULT '0' NOT NULL,
  CONSTRAINT "sale_lines_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE cascade,
  CONSTRAINT "sale_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "sale_lines_sale_idx" ON "sale_lines" ("sale_id");
CREATE INDEX IF NOT EXISTS "sale_lines_item_idx" ON "sale_lines" ("item_id");

CREATE TABLE IF NOT EXISTS "sale_returns" (
  "id" serial PRIMARY KEY NOT NULL,
  "sale_id" integer NOT NULL,
  "doc_date" date NOT NULL,
  "warehouse_id" integer NOT NULL,
  "note" text,
  "created_by" integer,
  "total" numeric(14, 2) DEFAULT '0' NOT NULL,
  "refunded" numeric(14, 2) DEFAULT '0' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "sale_returns_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE restrict,
  CONSTRAINT "sale_returns_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE restrict,
  CONSTRAINT "sale_returns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null
);
CREATE INDEX IF NOT EXISTS "sale_returns_sale_idx" ON "sale_returns" ("sale_id");
CREATE INDEX IF NOT EXISTS "sale_returns_date_idx" ON "sale_returns" ("doc_date");

CREATE TABLE IF NOT EXISTS "sale_return_lines" (
  "id" serial PRIMARY KEY NOT NULL,
  "return_id" integer NOT NULL,
  "sale_line_id" integer NOT NULL,
  "item_id" integer NOT NULL,
  "qty" numeric(12, 3) NOT NULL,
  "amount" numeric(14, 2) DEFAULT '0' NOT NULL,
  CONSTRAINT "sale_return_lines_return_id_sale_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "sale_returns"("id") ON DELETE cascade,
  CONSTRAINT "sale_return_lines_sale_line_id_sale_lines_id_fk" FOREIGN KEY ("sale_line_id") REFERENCES "sale_lines"("id") ON DELETE restrict,
  CONSTRAINT "sale_return_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "sale_return_lines_return_idx" ON "sale_return_lines" ("return_id");
CREATE INDEX IF NOT EXISTS "sale_return_lines_line_idx" ON "sale_return_lines" ("sale_line_id");

CREATE TABLE IF NOT EXISTS "purchases" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_no" varchar(50),
  "doc_date" date NOT NULL,
  "warehouse_id" integer NOT NULL,
  "note" text,
  "created_by" integer,
  "supplier_id" integer,
  "supplier_ref" varchar(64),
  "subtotal" numeric(14, 2) DEFAULT '0' NOT NULL,
  "discount" numeric(14, 2) DEFAULT '0' NOT NULL,
  "total" numeric(14, 2) DEFAULT '0' NOT NULL,
  "paid" numeric(14, 2) DEFAULT '0' NOT NULL,
  "payment_method" varchar(20) DEFAULT 'cash' NOT NULL,
  "status" varchar(10) DEFAULT 'posted' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "purchases_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE restrict,
  CONSTRAINT "purchases_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null,
  CONSTRAINT "purchases_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "purchases_date_idx" ON "purchases" ("doc_date");
CREATE INDEX IF NOT EXISTS "purchases_supplier_idx" ON "purchases" ("supplier_id");

CREATE TABLE IF NOT EXISTS "purchase_lines" (
  "id" serial PRIMARY KEY NOT NULL,
  "purchase_id" integer NOT NULL,
  "item_id" integer NOT NULL,
  "qty" numeric(12, 3) NOT NULL,
  "unit_price" numeric(14, 2) DEFAULT '0' NOT NULL,
  "discount" numeric(14, 2) DEFAULT '0' NOT NULL,
  "line_total" numeric(14, 2) DEFAULT '0' NOT NULL,
  CONSTRAINT "purchase_lines_purchase_id_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE cascade,
  CONSTRAINT "purchase_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "purchase_lines_purchase_idx" ON "purchase_lines" ("purchase_id");
CREATE INDEX IF NOT EXISTS "purchase_lines_item_idx" ON "purchase_lines" ("item_id");

CREATE TABLE IF NOT EXISTS "purchase_returns" (
  "id" serial PRIMARY KEY NOT NULL,
  "purchase_id" integer NOT NULL,
  "doc_date" date NOT NULL,
  "warehouse_id" integer NOT NULL,
  "note" text,
  "created_by" integer,
  "total" numeric(14, 2) DEFAULT '0' NOT NULL,
  "refunded" numeric(14, 2) DEFAULT '0' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "purchase_returns_purchase_id_purchases_id_fk" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE restrict,
  CONSTRAINT "purchase_returns_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE restrict,
  CONSTRAINT "purchase_returns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null
);
CREATE INDEX IF NOT EXISTS "purchase_returns_purchase_idx" ON "purchase_returns" ("purchase_id");

CREATE TABLE IF NOT EXISTS "purchase_return_lines" (
  "id" serial PRIMARY KEY NOT NULL,
  "return_id" integer NOT NULL,
  "purchase_line_id" integer NOT NULL,
  "item_id" integer NOT NULL,
  "qty" numeric(12, 3) NOT NULL,
  "amount" numeric(14, 2) DEFAULT '0' NOT NULL,
  CONSTRAINT "purchase_return_lines_return_id_purchase_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "purchase_returns"("id") ON DELETE cascade,
  CONSTRAINT "purchase_return_lines_purchase_line_id_purchase_lines_id_fk" FOREIGN KEY ("purchase_line_id") REFERENCES "purchase_lines"("id") ON DELETE restrict,
  CONSTRAINT "purchase_return_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "purchase_return_lines_return_idx" ON "purchase_return_lines" ("return_id");

CREATE TABLE IF NOT EXISTS "transfers" (
  "id" serial PRIMARY KEY NOT NULL,
  "doc_date" date NOT NULL,
  "from_warehouse_id" integer NOT NULL,
  "to_warehouse_id" integer NOT NULL,
  "note" text,
  "created_by" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "transfers_from_warehouse_id_warehouses_id_fk" FOREIGN KEY ("from_warehouse_id") REFERENCES "warehouses"("id") ON DELETE restrict,
  CONSTRAINT "transfers_to_warehouse_id_warehouses_id_fk" FOREIGN KEY ("to_warehouse_id") REFERENCES "warehouses"("id") ON DELETE restrict,
  CONSTRAINT "transfers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null
);
CREATE INDEX IF NOT EXISTS "transfers_date_idx" ON "transfers" ("doc_date");

CREATE TABLE IF NOT EXISTS "transfer_lines" (
  "id" serial PRIMARY KEY NOT NULL,
  "transfer_id" integer NOT NULL,
  "item_id" integer NOT NULL,
  "qty" numeric(12, 3) NOT NULL,
  CONSTRAINT "transfer_lines_transfer_id_transfers_id_fk" FOREIGN KEY ("transfer_id") REFERENCES "transfers"("id") ON DELETE cascade,
  CONSTRAINT "transfer_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "transfer_lines_transfer_idx" ON "transfer_lines" ("transfer_id");

CREATE TABLE IF NOT EXISTS "stock_adjustments" (
  "id" serial PRIMARY KEY NOT NULL,
  "doc_date" date NOT NULL,
  "warehouse_id" integer NOT NULL,
  "note" text,
  "created_by" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "stock_adjustments_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE restrict,
  CONSTRAINT "stock_adjustments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null
);
CREATE INDEX IF NOT EXISTS "stock_adjustments_date_idx" ON "stock_adjustments" ("doc_date");

CREATE TABLE IF NOT EXISTS "stock_adjustment_lines" (
  "id" serial PRIMARY KEY NOT NULL,
  "adjustment_id" integer NOT NULL,
  "item_id" integer NOT NULL,
  "qty" numeric(12, 3) NOT NULL,
  "unit_cost" numeric(14, 2) DEFAULT '0' NOT NULL,
  CONSTRAINT "stock_adjustment_lines_adjustment_id_stock_adjustments_id_fk" FOREIGN KEY ("adjustment_id") REFERENCES "stock_adjustments"("id") ON DELETE cascade,
  CONSTRAINT "stock_adjustment_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "stock_adjustment_lines_adj_idx" ON "stock_adjustment_lines" ("adjustment_id");

-- ───── নতুন পারমিশন (ফাংশন কোড) ─────
INSERT INTO "function_codes" ("code", "module", "name_en", "name_bn") VALUES
  ('purchases.view', 'purchase', 'Purchases — view', 'ক্রয় — দেখা'),
  ('purchases.create', 'purchase', 'Purchases — add', 'ক্রয় — নতুন যোগ'),
  ('purchases.return', 'purchase', 'Purchase returns', 'ক্রয় ফেরত'),
  ('inventory.view', 'inventory', 'Inventory — view stock', 'ইনভেন্টরি — স্টক দেখা'),
  ('inventory.adjust', 'inventory', 'Stock adjustment / opening stock', 'স্টক সমন্বয় / ওপেনিং স্টক'),
  ('transfers.manage', 'inventory', 'Warehouse transfers', 'ওয়্যারহাউস ট্রান্সফার'),
  ('sales.view', 'sale', 'Sales — view', 'বিক্রয় — দেখা'),
  ('sales.create', 'sale', 'Sales — add', 'বিক্রয় — নতুন যোগ'),
  ('sales.modify', 'sale', 'Sales — modify / void', 'বিক্রয় — পরিবর্তন / বাতিল'),
  ('sales.return', 'sale', 'Sale returns', 'বিক্রয় ফেরত')
ON CONFLICT ("code") DO UPDATE SET "module" = EXCLUDED."module", "name_en" = EXCLUDED."name_en", "name_bn" = EXCLUDED."name_bn";

-- Administrator রোলকে সব নতুন পারমিশন
INSERT INTO "role_functions" ("role_id", "function_code")
SELECT r."id", f."code" FROM "roles" r CROSS JOIN "function_codes" f WHERE r."name" = 'Administrator'
ON CONFLICT DO NOTHING;

SELECT 'ধাপ ২ সম্পন্ন' AS status, (SELECT count(*) FROM "function_codes") AS functions;
