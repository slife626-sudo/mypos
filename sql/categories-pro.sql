-- ════════════════════════════════════════════════════════════════
--  আইটেম ক্যাটাগরি — গাছ (ট্রি), ছবি, স্লাগ, ক্রম, বিবরণ, ফিচার্ড
--  বারবার চালালেও সমস্যা নেই।
-- ════════════════════════════════════════════════════════════════
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS slug        varchar(150);
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS image_url   varchar(1000);
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS sort_order  integer NOT NULL DEFAULT 0;
ALTER TABLE item_categories ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false;

-- পুরনো "code" (যেমন qawmi-class-kg) থেকে স্লাগ; ফাঁকা/ডুপ্লিকেট হলে id জুড়ে দেওয়া
UPDATE item_categories c
   SET slug = lower(regexp_replace(regexp_replace(btrim(c.code), '[^A-Za-z0-9]+', '-', 'g'), '(^-+|-+$)', '', 'g'))
 WHERE c.slug IS NULL AND c.code IS NOT NULL AND btrim(c.code) <> '';
UPDATE item_categories SET slug = NULL WHERE slug = '';
UPDATE item_categories c SET slug = c.slug || '-' || c.id
 WHERE c.slug IS NOT NULL
   AND EXISTS (SELECT 1 FROM item_categories d WHERE lower(d.slug) = lower(c.slug) AND d.id < c.id);
CREATE UNIQUE INDEX IF NOT EXISTS item_categories_slug_uq ON item_categories (lower(slug)) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS item_categories_parent_idx ON item_categories (parent_id);

-- ক্রম: আগে কিছু না থাকলে নাম অনুযায়ী ১০, ২০, ৩০…
UPDATE item_categories c SET sort_order = x.rn * 10
  FROM (SELECT id, row_number() OVER (PARTITION BY parent_id ORDER BY coalesce(name_bn, name)) AS rn FROM item_categories) x
 WHERE x.id = c.id AND NOT EXISTS (SELECT 1 FROM item_categories WHERE sort_order <> 0);

-- নিজেকে বা নিজের সাব-ক্যাটাগরিকে প্যারেন্ট বানানো আটকানো (লুপ)
CREATE OR REPLACE FUNCTION item_categories_no_cycle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.parent_id IS NULL THEN RETURN NEW; END IF;
  IF NEW.parent_id = NEW.id OR EXISTS (
    WITH RECURSIVE up AS (
      SELECT id, parent_id FROM item_categories WHERE id = NEW.parent_id
      UNION ALL
      SELECT c.id, c.parent_id FROM item_categories c JOIN up ON c.id = up.parent_id
    ) SELECT 1 FROM up WHERE id = NEW.id
  ) THEN
    RAISE EXCEPTION 'category cycle: a category cannot be inside itself';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS item_categories_no_cycle_trg ON item_categories;
CREATE TRIGGER item_categories_no_cycle_trg BEFORE INSERT OR UPDATE OF parent_id ON item_categories
  FOR EACH ROW EXECUTE FUNCTION item_categories_no_cycle();

SELECT count(*) AS categories, count(slug) AS with_slug FROM item_categories;
