-- WIL ERP — আইটেম পেইজের নতুন ফিল্ড (ভেরিয়েন্ট/বারকোড, কমিশন, প্যাকেজ, ই-বুক, ইকমার্স অপশন ইত্যাদি)
-- Neon SQL Editor-এ পুরোটা পেস্ট করে Run চাপুন। দুবার চালালেও সমস্যা নেই।

ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "item_type" varchar(10) DEFAULT 'product' NOT NULL;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "price_tiers" jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "keywords" text;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "translator_id" integer;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "editor_id" integer;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "language" varchar(30);
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "binding" varchar(30);
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "page_count" integer;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "country" varchar(50);
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "pub_year" integer;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "weight_gm" integer;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "description" text;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "sample_pdf_url" text;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "ebook" varchar(3);
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "free_ebook" varchar(3);
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "ebook_format" varchar(10);
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "ebook_url" text;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "is_featured" boolean DEFAULT false NOT NULL;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "is_bestseller" boolean DEFAULT false NOT NULL;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "pin_new" boolean DEFAULT false NOT NULL;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "pinned_at" timestamp with time zone;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "pin_until" date;
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "is_package" boolean DEFAULT false NOT NULL;

DO $$ BEGIN
  ALTER TABLE "items" ADD CONSTRAINT "items_translator_id_authors_id_fk" FOREIGN KEY ("translator_id") REFERENCES "authors"("id") ON DELETE restrict;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "items" ADD CONSTRAINT "items_editor_id_authors_id_fk" FOREIGN KEY ("editor_id") REFERENCES "authors"("id") ON DELETE restrict;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "items_publication_idx" ON "items" ("publication_id");
CREATE INDEX IF NOT EXISTS "items_author_idx" ON "items" ("author_id");
CREATE INDEX IF NOT EXISTS "items_category_idx" ON "items" ("category_id");

-- বারকোড / ভেরিয়েন্ট (একই বইয়ের আলাদা সংস্করণ বা দাম)
CREATE TABLE IF NOT EXISTS "item_variants" (
  "id" serial PRIMARY KEY NOT NULL,
  "item_id" integer NOT NULL,
  "barcode" varchar(64) NOT NULL,
  "description" varchar(200),
  "price" numeric(14, 2) DEFAULT '0' NOT NULL,
  "tiers" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "launch_date" date,
  "status" varchar(12) DEFAULT 'LIVE' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "item_variants_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE cascade
);
CREATE UNIQUE INDEX IF NOT EXISTS "item_variants_barcode_uq" ON "item_variants" ("barcode");
CREATE INDEX IF NOT EXISTS "item_variants_item_idx" ON "item_variants" ("item_id");

CREATE TABLE IF NOT EXISTS "item_extra_categories" (
  "item_id" integer NOT NULL,
  "category_id" integer NOT NULL,
  CONSTRAINT "item_extra_categories_item_id_category_id_pk" PRIMARY KEY ("item_id", "category_id"),
  CONSTRAINT "item_extra_categories_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE cascade,
  CONSTRAINT "item_extra_categories_category_id_item_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "item_categories"("id") ON DELETE cascade
);

CREATE TABLE IF NOT EXISTS "item_tags" (
  "item_id" integer NOT NULL,
  "tag" varchar(150) NOT NULL,
  CONSTRAINT "item_tags_item_id_tag_pk" PRIMARY KEY ("item_id", "tag"),
  CONSTRAINT "item_tags_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE cascade
);
CREATE INDEX IF NOT EXISTS "item_tags_tag_idx" ON "item_tags" ("tag");

CREATE TABLE IF NOT EXISTS "item_companies" (
  "item_id" integer NOT NULL,
  "company_id" integer NOT NULL,
  CONSTRAINT "item_companies_item_id_company_id_pk" PRIMARY KEY ("item_id", "company_id"),
  CONSTRAINT "item_companies_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE cascade,
  CONSTRAINT "item_companies_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE cascade
);

-- ওয়্যারহাউসভিত্তিক রিঅর্ডার লেভেল (না থাকলে items.reorder_level = Default)
CREATE TABLE IF NOT EXISTS "item_reorder_levels" (
  "item_id" integer NOT NULL,
  "warehouse_id" integer NOT NULL,
  "level" integer NOT NULL,
  CONSTRAINT "item_reorder_levels_item_id_warehouse_id_pk" PRIMARY KEY ("item_id", "warehouse_id"),
  CONSTRAINT "item_reorder_levels_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE cascade,
  CONSTRAINT "item_reorder_levels_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE cascade
);

-- প্যাকেজ (বান্ডেল): বিক্রি হলে উপাদান আইটেমগুলোর স্টক কমে
CREATE TABLE IF NOT EXISTS "package_components" (
  "package_id" integer NOT NULL,
  "component_id" integer NOT NULL,
  "qty" numeric(12, 3) NOT NULL,
  CONSTRAINT "package_components_package_id_component_id_pk" PRIMARY KEY ("package_id", "component_id"),
  CONSTRAINT "package_components_package_id_items_id_fk" FOREIGN KEY ("package_id") REFERENCES "items"("id") ON DELETE cascade,
  CONSTRAINT "package_components_component_id_items_id_fk" FOREIGN KEY ("component_id") REFERENCES "items"("id") ON DELETE restrict
);

SELECT 'আইটেম আপডেট সম্পন্ন' AS status;
