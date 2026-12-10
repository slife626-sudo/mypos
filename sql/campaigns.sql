-- ওয়েবসাইটের ক্যাম্পেইন / অফার (ছাড় শুধু ওয়েবসাইটে; দোকানের বিক্রয়ে কোনো প্রভাব নেই)
-- shop.sql চালানোর পরে চালাবেন। বারবার চালালেও সমস্যা নেই।

-- ১) ক্যাম্পেইন
CREATE TABLE IF NOT EXISTS web_campaigns (
  id            serial PRIMARY KEY,
  title         varchar(150) NOT NULL,
  slug          varchar(120) NOT NULL UNIQUE,
  kind          varchar(20)  NOT NULL DEFAULT 'discount',  -- discount | flash | freeship
  subtitle      varchar(300),
  description   text,
  image_url     varchar(1000),   -- "আজকের অফার" পাতার চারকোনা ছবি
  banner_url    varchar(1000),   -- ক্যাম্পেইন পাতার উপরের চওড়া ব্যানার
  color         varchar(9)   NOT NULL DEFAULT '#dc3545',
  badge         varchar(40),     -- বইয়ের কার্ডে ছোট লেবেল, যেমন "ফ্ল্যাশ সেল"
  discount_pct  numeric(5,2) NOT NULL DEFAULT 0,
  scope         varchar(20)  NOT NULL DEFAULT 'items',     -- items | category | publisher | author | all
  scope_id      integer,
  starts_at     timestamptz,
  ends_at       timestamptz,
  active        boolean      NOT NULL DEFAULT true,
  sort_order    integer      NOT NULL DEFAULT 0,
  created_at    timestamptz  NOT NULL DEFAULT now(),
  updated_at    timestamptz  NOT NULL DEFAULT now()
);

-- ২) ক্যাম্পেইনের বই (হাতে বাছাই; discount_pct খালি = ক্যাম্পেইনের ছাড়)
CREATE TABLE IF NOT EXISTS web_campaign_items (
  campaign_id   integer NOT NULL REFERENCES web_campaigns(id) ON DELETE CASCADE,
  item_id       integer NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  discount_pct  numeric(5,2),
  sort_order    integer NOT NULL DEFAULT 0,
  PRIMARY KEY (campaign_id, item_id)
);
CREATE INDEX IF NOT EXISTS web_campaign_items_item_idx ON web_campaign_items (item_id);

-- ৩) একটা বই এখন কোন কোন চলতি ক্যাম্পেইনে আছে (ছাড়সহ)
CREATE OR REPLACE FUNCTION web_item_camps(p_item integer)
RETURNS TABLE (id integer, kind varchar, badge varchar, color varchar, disc numeric, ends_at timestamptz)
LANGUAGE sql STABLE AS $$
  SELECT c.id, c.kind, c.badge, c.color,
         least(90, greatest(0, coalesce(ci.discount_pct, c.discount_pct))) AS disc, c.ends_at
  FROM web_campaigns c
  JOIN items i ON i.id = p_item
  LEFT JOIN web_campaign_items ci ON ci.campaign_id = c.id AND ci.item_id = p_item
  WHERE c.active
    AND (c.starts_at IS NULL OR c.starts_at <= now())
    AND (c.ends_at IS NULL OR c.ends_at > now())
    AND (
      ci.item_id IS NOT NULL
      OR c.scope = 'all'
      OR (c.scope = 'publisher' AND i.publication_id = c.scope_id)
      OR (c.scope = 'author' AND i.author_id = c.scope_id)
      OR (c.scope = 'category' AND (
            i.category_id IN (WITH RECURSIVE t(cid) AS (SELECT c.scope_id UNION ALL SELECT x.id FROM item_categories x JOIN t ON x.parent_id = t.cid) SELECT cid FROM t)
         OR EXISTS (SELECT 1 FROM item_extra_categories e WHERE e.item_id = i.id AND e.category_id IN
              (WITH RECURSIVE t(cid) AS (SELECT c.scope_id UNION ALL SELECT x.id FROM item_categories x JOIN t ON x.parent_id = t.cid) SELECT cid FROM t))))
    )
$$;

-- ৪) চলতি ক্যাম্পেইনের সবচেয়ে বড় ছাড় (না থাকলে 0)
CREATE OR REPLACE FUNCTION web_camp_disc(p_item integer)
RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT coalesce(max(disc), 0) FROM web_item_camps(p_item)
$$;

-- ৫) হোমপেইজের নতুন দুই ধরনের সেকশন (বন্ধ অবস্থায় — ERP-র ওয়েবসাইট সেকশন থেকে চালু করবেন)
INSERT INTO web_sections (title_bn, title_en, slug, placement, source, sort_by, item_limit, layout, sort_order, settings, active)
VALUES ('বিষয়ভিত্তিক বেস্টসেলার', 'Bestsellers by subject', 'home-rank-cols', 'home', 'catrank', 'bestseller', 6, 'carousel', 60, '{"perCat":4}'::jsonb, false),
       ('বিষয়ভিত্তিক বই', 'Books by subject', 'home-box-cols', 'home', 'catbox', 'newest', 8, 'carousel', 70, '{"perCat":4}'::jsonb, false)
ON CONFLICT (slug) DO NOTHING;
