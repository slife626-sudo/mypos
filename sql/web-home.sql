-- ওয়েবসাইটের হোমপেইজ: ব্যানার স্লাইডার, ভরসার স্ট্রিপ, ক্যাটাগরি গ্রিড, জনপ্রিয় লেখক/প্রকাশনী
-- category-fields-web.sql চালানোর পরে চালাবেন। বারবার চালালেও সমস্যা নেই।

-- ১) সেকশনের বাড়তি সেটিং (যেমন ভরসার স্ট্রিপের লেখা, গ্রিডে কয়টা সাব-ক্যাটাগরি)
ALTER TABLE web_sections ADD COLUMN IF NOT EXISTS settings jsonb;

-- ২) ব্যানার / ক্যাম্পেইন — হোমপেইজের স্লাইডার বা কোনো ক্যাটাগরি পাতার উপরে
CREATE TABLE IF NOT EXISTS web_banners (
  id               serial PRIMARY KEY,
  title_bn         varchar(200) NOT NULL,
  subtitle         varchar(300),
  tag              varchar(60),
  image_url        varchar(1000),
  mobile_image_url varchar(1000),
  link_url         varchar(500),
  button_text      varchar(60),
  bg_color         varchar(30),
  placement        varchar(30)  NOT NULL DEFAULT 'home',   -- home | category
  category_id      integer REFERENCES item_categories(id) ON DELETE SET NULL,
  starts_on        date,
  ends_on          date,
  sort_order       integer NOT NULL DEFAULT 0,
  active           boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS web_banners_place_idx ON web_banners (placement, sort_order);

-- ৩) হোমপেইজের নতুন সেকশনগুলো (আপনার এখনকার সাইটের ক্রমে)
INSERT INTO web_sections (title_bn, title_en, slug, placement, source, item_limit, layout, sort_order, settings)
VALUES ('ব্যানার স্লাইডার', 'Hero banners', 'home-hero', 'home', 'hero', 10, 'banner', 1, NULL),
       ('ভরসার স্ট্রিপ', 'Trust strip', 'home-trust', 'home', 'trust', 4, 'grid', 2,
        '{"items":[{"icon":"truck","title":"দ্রুত ডেলিভারি","sub":"সারা বাংলাদেশে"},{"icon":"journals","title":"১০,০০০+ বই","sub":"বিশাল সংগ্রহ"},{"icon":"patch-check-fill","title":"বিশ্বস্ত বই","sub":"সহীহ আকীদার বই"},{"icon":"shield-check","title":"নিরাপদ পেমেন্ট","sub":"bKash ও SSLCommerz"}]}'::jsonb),
       ('ক্যাটাগরি গ্রিড', 'Category grid', 'home-category-grid', 'home', 'catgrid', 8, 'carousel', 3, '{"children":4}'::jsonb),
       ('ফিচার্ড বইসমূহ', 'Featured books', 'featured-books', 'home', 'featured', 12, 'carousel', 25, NULL),
       ('জনপ্রিয় লেখক', 'Popular authors', 'popular-authors', 'home', 'authors', 12, 'carousel', 90, NULL),
       ('জনপ্রিয় প্রকাশনী', 'Popular publishers', 'popular-publishers', 'home', 'publishers', 12, 'carousel', 95, NULL)
ON CONFLICT (slug) DO NOTHING;
UPDATE web_sections SET title_bn = 'জনপ্রিয় বই' WHERE slug = 'bestsellers' AND title_bn = 'বেস্টসেলার';

-- ৪) "বিষয়" মেনু খালি থাকলে: ইসলামী বইয়ের সরাসরি সাব-ক্যাটাগরিগুলো মেনুতে
UPDATE item_categories c SET show_in_menu = true
  FROM item_categories p
 WHERE c.parent_id = p.id AND p.slug = 'islamic-books' AND c.active
   AND NOT EXISTS (SELECT 1 FROM item_categories x WHERE x.show_in_menu);

-- ৫) গ্রিডে দেখানোর মতো ফিচার্ড ক্যাটাগরি না থাকলে: বই-এর মূল ভাগগুলো
UPDATE item_categories c SET is_featured = true
  FROM item_categories p
 WHERE c.parent_id = p.id AND p.slug = 'books' AND c.active
   AND NOT EXISTS (SELECT 1 FROM item_categories x WHERE x.is_featured AND x.active);

SELECT (SELECT count(*) FROM web_sections) AS "ওয়েব সেকশন",
       (SELECT count(*) FROM item_categories WHERE show_in_menu) AS "মেনুতে ক্যাটাগরি",
       (SELECT count(*) FROM item_categories WHERE is_featured AND active) AS "ফিচার্ড ক্যাটাগরি",
       (SELECT count(*) FROM web_banners) AS "ব্যানার";
