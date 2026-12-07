-- WIL ERP — ধাপ ১: Neon SQL Editor-এ পুরোটা একবারে পেস্ট করে Run চাপুন।
-- দুবার চালালেও সমস্যা নেই।

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS "companies" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_id" integer,
  "parent_id" integer,
  "code" varchar(32) NOT NULL,
  "name" varchar(200) NOT NULL,
  "name_bn" varchar(200),
  "phone" varchar(50),
  "address" text,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "companies_parent_id_companies_id_fk" FOREIGN KEY ("parent_id") REFERENCES "companies"("id") ON DELETE restrict
);
CREATE UNIQUE INDEX IF NOT EXISTS "companies_code_uq" ON "companies" ("code");
CREATE INDEX IF NOT EXISTS "companies_legacy_idx" ON "companies" ("legacy_id");

CREATE TABLE IF NOT EXISTS "warehouses" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_id" integer,
  "company_id" integer NOT NULL,
  "code" varchar(32) NOT NULL,
  "name" varchar(200) NOT NULL,
  "name_bn" varchar(200),
  "address" text,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "warehouses_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE restrict
);
CREATE UNIQUE INDEX IF NOT EXISTS "warehouses_code_uq" ON "warehouses" ("code");
CREATE INDEX IF NOT EXISTS "warehouses_legacy_idx" ON "warehouses" ("legacy_id");

CREATE TABLE IF NOT EXISTS "users" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_id" integer,
  "username" varchar(64) NOT NULL,
  "full_name" varchar(200) NOT NULL,
  "email" varchar(200),
  "phone" varchar(50),
  "password_hash" varchar(200) NOT NULL,
  "is_superadmin" boolean DEFAULT false NOT NULL,
  "preferred_lang" varchar(2) DEFAULT 'bn' NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "last_login_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "users_username_uq" ON "users" ("username");

CREATE TABLE IF NOT EXISTS "roles" (
  "id" serial PRIMARY KEY NOT NULL,
  "name" varchar(100) NOT NULL,
  "description" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "roles_name_uq" ON "roles" ("name");

CREATE TABLE IF NOT EXISTS "function_codes" (
  "code" varchar(64) PRIMARY KEY NOT NULL,
  "module" varchar(32) NOT NULL,
  "name_en" varchar(200) NOT NULL,
  "name_bn" varchar(200) NOT NULL
);

CREATE TABLE IF NOT EXISTS "role_functions" (
  "role_id" integer NOT NULL,
  "function_code" varchar(64) NOT NULL,
  CONSTRAINT "role_functions_role_id_function_code_pk" PRIMARY KEY ("role_id", "function_code"),
  CONSTRAINT "role_functions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE cascade,
  CONSTRAINT "role_functions_function_code_function_codes_code_fk" FOREIGN KEY ("function_code") REFERENCES "function_codes"("code") ON DELETE cascade
);

CREATE TABLE IF NOT EXISTS "user_roles" (
  "user_id" integer NOT NULL,
  "role_id" integer NOT NULL,
  CONSTRAINT "user_roles_user_id_role_id_pk" PRIMARY KEY ("user_id", "role_id"),
  CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade,
  CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE cascade
);

CREATE TABLE IF NOT EXISTS "user_companies" (
  "user_id" integer NOT NULL,
  "company_id" integer NOT NULL,
  CONSTRAINT "user_companies_user_id_company_id_pk" PRIMARY KEY ("user_id", "company_id"),
  CONSTRAINT "user_companies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade,
  CONSTRAINT "user_companies_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE cascade
);

CREATE TABLE IF NOT EXISTS "user_warehouses" (
  "user_id" integer NOT NULL,
  "warehouse_id" integer NOT NULL,
  CONSTRAINT "user_warehouses_user_id_warehouse_id_pk" PRIMARY KEY ("user_id", "warehouse_id"),
  CONSTRAINT "user_warehouses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade,
  CONSTRAINT "user_warehouses_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE cascade
);

CREATE TABLE IF NOT EXISTS "item_categories" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_id" integer,
  "parent_id" integer,
  "code" varchar(32),
  "name" varchar(200) NOT NULL,
  "name_bn" varchar(200),
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "item_categories_parent_id_item_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "item_categories"("id") ON DELETE restrict
);
CREATE INDEX IF NOT EXISTS "item_categories_legacy_idx" ON "item_categories" ("legacy_id");

CREATE TABLE IF NOT EXISTS "authors" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_id" integer,
  "name" varchar(200) NOT NULL,
  "name_bn" varchar(200),
  "bio" text,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "authors_name_idx" ON "authors" ("name");
CREATE INDEX IF NOT EXISTS "authors_legacy_idx" ON "authors" ("legacy_id");

CREATE TABLE IF NOT EXISTS "publications" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_id" integer,
  "name" varchar(200) NOT NULL,
  "name_bn" varchar(200),
  "phone" varchar(50),
  "address" text,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "publications_name_idx" ON "publications" ("name");
CREATE INDEX IF NOT EXISTS "publications_legacy_idx" ON "publications" ("legacy_id");

CREATE TABLE IF NOT EXISTS "items" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_id" integer,
  "sku" varchar(64) NOT NULL,
  "barcode" varchar(64),
  "isbn" varchar(32),
  "name" varchar(300) NOT NULL,
  "name_bn" varchar(300),
  "category_id" integer,
  "author_id" integer,
  "publication_id" integer,
  "unit" varchar(16) DEFAULT 'pcs' NOT NULL,
  "purchase_price" numeric(14, 2) DEFAULT '0' NOT NULL,
  "sale_price" numeric(14, 2) DEFAULT '0' NOT NULL,
  "reorder_level" integer DEFAULT 0 NOT NULL,
  "is_ecommerce" boolean DEFAULT false NOT NULL,
  "image_url" text,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "items_category_id_item_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "item_categories"("id") ON DELETE restrict,
  CONSTRAINT "items_author_id_authors_id_fk" FOREIGN KEY ("author_id") REFERENCES "authors"("id") ON DELETE restrict,
  CONSTRAINT "items_publication_id_publications_id_fk" FOREIGN KEY ("publication_id") REFERENCES "publications"("id") ON DELETE restrict
);
CREATE UNIQUE INDEX IF NOT EXISTS "items_sku_uq" ON "items" ("sku");
CREATE INDEX IF NOT EXISTS "items_barcode_idx" ON "items" ("barcode");
CREATE INDEX IF NOT EXISTS "items_name_idx" ON "items" ("name");
CREATE INDEX IF NOT EXISTS "items_legacy_idx" ON "items" ("legacy_id");

CREATE TABLE IF NOT EXISTS "customers" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_id" integer,
  "code" varchar(32),
  "name" varchar(200) NOT NULL,
  "phone" varchar(50),
  "email" varchar(200),
  "address" text,
  "opening_balance" numeric(14, 2) DEFAULT '0' NOT NULL,
  "credit_limit" numeric(14, 2) DEFAULT '0' NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "customers_name_idx" ON "customers" ("name");
CREATE INDEX IF NOT EXISTS "customers_phone_idx" ON "customers" ("phone");
CREATE INDEX IF NOT EXISTS "customers_legacy_idx" ON "customers" ("legacy_id");

CREATE TABLE IF NOT EXISTS "suppliers" (
  "id" serial PRIMARY KEY NOT NULL,
  "legacy_id" integer,
  "code" varchar(32),
  "name" varchar(200) NOT NULL,
  "phone" varchar(50),
  "email" varchar(200),
  "address" text,
  "opening_balance" numeric(14, 2) DEFAULT '0' NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "suppliers_name_idx" ON "suppliers" ("name");
CREATE INDEX IF NOT EXISTS "suppliers_legacy_idx" ON "suppliers" ("legacy_id");

-- ───── প্রাথমিক ডেটা ─────

INSERT INTO "function_codes" ("code", "module", "name_en", "name_bn") VALUES
  ('dashboard.view', 'general', 'View dashboard', 'ড্যাশবোর্ড দেখা'),
  ('users.manage', 'config', 'Manage users', 'ইউজার ব্যবস্থাপনা'),
  ('roles.manage', 'config', 'Manage roles & functions', 'রোল ও ফাংশন ব্যবস্থাপনা'),
  ('companies.view', 'config', 'Company Hierarchy — view', 'কোম্পানি — দেখা'),
  ('companies.edit', 'config', 'Company Hierarchy — add/edit/delete', 'কোম্পানি — যোগ/এডিট/ডিলিট'),
  ('warehouses.view', 'config', 'Warehouses — view', 'ওয়্যারহাউস — দেখা'),
  ('warehouses.edit', 'config', 'Warehouses — add/edit/delete', 'ওয়্যারহাউস — যোগ/এডিট/ডিলিট'),
  ('item-categories.view', 'config', 'Item Category — view', 'আইটেম ক্যাটাগরি — দেখা'),
  ('item-categories.edit', 'config', 'Item Category — add/edit/delete', 'আইটেম ক্যাটাগরি — যোগ/এডিট/ডিলিট'),
  ('authors.view', 'config', 'Authors — view', 'লেখক — দেখা'),
  ('authors.edit', 'config', 'Authors — add/edit/delete', 'লেখক — যোগ/এডিট/ডিলিট'),
  ('publications.view', 'config', 'Publications — view', 'প্রকাশনী — দেখা'),
  ('publications.edit', 'config', 'Publications — add/edit/delete', 'প্রকাশনী — যোগ/এডিট/ডিলিট'),
  ('items.view', 'accounting', 'Items — view', 'আইটেম — দেখা'),
  ('items.edit', 'accounting', 'Items — add/edit/delete', 'আইটেম — যোগ/এডিট/ডিলিট'),
  ('customers.view', 'accounting', 'Customers — view', 'কাস্টমার — দেখা'),
  ('customers.edit', 'accounting', 'Customers — add/edit/delete', 'কাস্টমার — যোগ/এডিট/ডিলিট'),
  ('suppliers.view', 'accounting', 'Suppliers — view', 'সাপ্লায়ার — দেখা'),
  ('suppliers.edit', 'accounting', 'Suppliers — add/edit/delete', 'সাপ্লায়ার — যোগ/এডিট/ডিলিট')
ON CONFLICT ("code") DO UPDATE SET "module" = EXCLUDED."module", "name_en" = EXCLUDED."name_en", "name_bn" = EXCLUDED."name_bn";

INSERT INTO "roles" ("name", "description") VALUES ('Administrator', 'Full access')
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "role_functions" ("role_id", "function_code")
SELECT r."id", f."code" FROM "roles" r CROSS JOIN "function_codes" f WHERE r."name" = 'Administrator'
ON CONFLICT DO NOTHING;

INSERT INTO "companies" ("code", "name", "name_bn") VALUES ('WIL', 'WIL', 'ডব্লিউআইএল')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "warehouses" ("code", "name", "company_id")
SELECT 'RANIBAZAR', 'WIL RaniBazar', c."id" FROM "companies" c WHERE c."code" = 'WIL'
ON CONFLICT ("code") DO NOTHING;

-- অ্যাডমিন ইউজার: admin / YFlsQBgTitGQYT  (লগইনের পর Config → ইউজার থেকে পাসওয়ার্ড বদলে নিন)
INSERT INTO "users" ("username", "full_name", "password_hash", "is_superadmin")
VALUES ('admin', 'Administrator', crypt('YFlsQBgTitGQYT', gen_salt('bf', 10)), true)
ON CONFLICT ("username") DO NOTHING;

INSERT INTO "user_roles" ("user_id", "role_id")
SELECT u."id", r."id" FROM "users" u, "roles" r WHERE u."username" = 'admin' AND r."name" = 'Administrator'
ON CONFLICT DO NOTHING;

INSERT INTO "user_companies" ("user_id", "company_id")
SELECT u."id", c."id" FROM "users" u, "companies" c WHERE u."username" = 'admin' AND c."code" = 'WIL'
ON CONFLICT DO NOTHING;

INSERT INTO "user_warehouses" ("user_id", "warehouse_id")
SELECT u."id", w."id" FROM "users" u, "warehouses" w WHERE u."username" = 'admin' AND w."code" = 'RANIBAZAR'
ON CONFLICT DO NOTHING;

SELECT 'সম্পন্ন' AS status, (SELECT count(*) FROM "function_codes") AS functions, (SELECT count(*) FROM "users") AS users;
