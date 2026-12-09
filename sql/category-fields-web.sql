-- ════════════════════════════════════════════════════════════════
--  ক্যাটাগরিভিত্তিক ফিল্ড (বই / কাপড় / কাগজ … আলাদা ফিল্ড) + ওয়েবসাইট সেকশন
--  আগে categories-pro.sql চালানো থাকতে হবে। বারবার চালালেও সমস্যা নেই।
-- ════════════════════════════════════════════════════════════════

-- ১) আইটেমের বাড়তি ফিল্ডের মান (যেমন {"size":"XL","color":"লাল"})
ALTER TABLE items ADD COLUMN IF NOT EXISTS attributes jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS items_attributes_gin ON items USING gin (attributes);

-- ২) ক্যাটাগরিতে: কোন বিল্ট-ইন ফিল্ড (লেখক, প্রকাশনী, পৃষ্ঠা …) দেখাবে — NULL = প্যারেন্ট থেকে
--    আর ওয়েবসাইটের সেটিং
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS builtin_fields  jsonb;
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS show_on_web     boolean NOT NULL DEFAULT true;
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS show_in_menu    boolean NOT NULL DEFAULT false;
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS seo_title       varchar(200);
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS seo_description varchar(500);

-- ৩) ক্যাটাগরির নিজস্ব ফিল্ড — সাব-ক্যাটাগরিগুলো উত্তরাধিকারসূত্রে পায়
CREATE TABLE IF NOT EXISTS category_fields (
  id           serial PRIMARY KEY,
  category_id  integer NOT NULL REFERENCES item_categories(id) ON DELETE CASCADE,
  key          varchar(50)  NOT NULL,
  label_bn     varchar(100) NOT NULL,
  label_en     varchar(100),
  field_type   varchar(20)  NOT NULL DEFAULT 'text',   -- text | number | select | multiselect | boolean | date | textarea | color
  options      text,                                   -- select-এর পছন্দ, প্রতি লাইনে একটা
  unit         varchar(20),
  placeholder  varchar(150),
  help         varchar(300),
  required     boolean NOT NULL DEFAULT false,
  show_on_web  boolean NOT NULL DEFAULT true,
  filterable   boolean NOT NULL DEFAULT false,         -- ওয়েবসাইটে এটা দিয়ে ফিল্টার
  sort_order   integer NOT NULL DEFAULT 0,
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (category_id, key)
);

-- ৪) ওয়েবসাইটের সেকশন (হোমপেইজের সারি, ক্যাটাগরি পাতার ব্লক ইত্যাদি)
CREATE TABLE IF NOT EXISTS web_sections (
  id           serial PRIMARY KEY,
  title_bn     varchar(150) NOT NULL,
  title_en     varchar(150),
  slug         varchar(120) NOT NULL UNIQUE,
  placement    varchar(30)  NOT NULL DEFAULT 'home',      -- home | category | sidebar | menu | landing
  source       varchar(20)  NOT NULL DEFAULT 'category',  -- category | new | bestseller | featured | preorder | manual
  category_id  integer REFERENCES item_categories(id) ON DELETE SET NULL,
  include_sub  boolean NOT NULL DEFAULT true,
  sort_by      varchar(20)  NOT NULL DEFAULT 'newest',    -- newest | bestseller | price_asc | price_desc | name | random | manual
  item_limit   integer NOT NULL DEFAULT 12,
  layout       varchar(20)  NOT NULL DEFAULT 'carousel',  -- carousel | grid | list | banner
  in_stock_only boolean NOT NULL DEFAULT false,
  banner_url   varchar(1000),
  link_url     varchar(500),
  starts_on    date,
  ends_on      date,
  sort_order   integer NOT NULL DEFAULT 0,
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS web_section_items (
  section_id   integer NOT NULL REFERENCES web_sections(id) ON DELETE CASCADE,
  item_id      integer NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  sort_order   integer NOT NULL DEFAULT 0,
  PRIMARY KEY (section_id, item_id)
);

-- ৫) শুরুর সেটিং: "বই"-এ সব বিল্ট-ইন ফিল্ড; "স্টেশনারী ও উপহার"-এ শুধু ওজন + নিজস্ব কয়েকটা ফিল্ড
UPDATE item_categories SET builtin_fields =
  '["author","publisher","translator","editor","language","binding","pageCount","country","pubYear","weightGm","samplePdf","ebook"]'::jsonb
 WHERE slug = 'books' AND builtin_fields IS NULL;
UPDATE item_categories SET builtin_fields = '["weightGm","country"]'::jsonb
 WHERE slug = 'stationery' AND builtin_fields IS NULL;
INSERT INTO category_fields (category_id, key, label_bn, label_en, field_type, options, unit, sort_order, filterable)
SELECT c.id, v.key, v.bn, v.en, v.t, v.o, v.u, v.s, v.f
  FROM item_categories c,
       (VALUES ('brand','ব্র্যান্ড','Brand','text',NULL,NULL,10,true),
               ('size','সাইজ','Size','text',NULL,NULL,20,true),
               ('color','রং','Color','color',NULL,NULL,30,true),
               ('material','উপাদান','Material','text',NULL,NULL,40,false)) v(key,bn,en,t,o,u,s,f)
 WHERE c.slug = 'stationery'
ON CONFLICT (category_id, key) DO NOTHING;
INSERT INTO category_fields (category_id, key, label_bn, label_en, field_type, options, unit, sort_order)
SELECT c.id, 'gsm', 'কাগজের পুরুত্ব', 'Paper GSM', 'number', NULL, 'GSM', 50 FROM item_categories c WHERE c.slug = 'paper'
ON CONFLICT (category_id, key) DO NOTHING;
INSERT INTO category_fields (category_id, key, label_bn, label_en, field_type, options, sort_order)
SELECT c.id, 'lines', 'প্রতি পৃষ্ঠায় লাইন', 'Lines per page', 'select', E'১৩ লাইন\n১৫ লাইন\n১৬ লাইন\nঅন্যান্য', 10 FROM item_categories c WHERE c.slug = 'quran-sharif'
ON CONFLICT (category_id, key) DO NOTHING;

-- ৬) শুরুর কয়েকটা ওয়েবসাইট সেকশন (পরে বদলানো যাবে)
INSERT INTO web_sections (title_bn, title_en, slug, placement, source, sort_by, item_limit, layout, sort_order)
VALUES ('নতুন বই', 'New arrivals', 'new-arrivals', 'home', 'new', 'newest', 12, 'carousel', 10),
       ('বেস্টসেলার', 'Bestsellers', 'bestsellers', 'home', 'bestseller', 'bestseller', 12, 'carousel', 20),
       ('প্রি-অর্ডার', 'Pre-order', 'pre-order', 'home', 'preorder', 'newest', 12, 'carousel', 30)
ON CONFLICT (slug) DO NOTHING;
INSERT INTO web_sections (title_bn, title_en, slug, placement, source, category_id, sort_by, item_limit, layout, sort_order)
SELECT 'ইসলামী বই', 'Islamic books', 'home-islamic-books', 'home', 'category', id, 'newest', 12, 'carousel', 40
  FROM item_categories WHERE slug = 'islamic-books'
ON CONFLICT (slug) DO NOTHING;

SELECT (SELECT count(*) FROM category_fields) AS "ক্যাটাগরি ফিল্ড", (SELECT count(*) FROM web_sections) AS "ওয়েব সেকশন";
