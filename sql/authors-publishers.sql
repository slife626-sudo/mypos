-- ════════════════════════════════════════════════════════════════
--  লেখক ও প্রকাশনী: ছোট নাম, slug, ছবি/লোগো, পরিচিতি, বিকল্প বানান, জনপ্রিয়
--  বারবার চালালেও সমস্যা নেই।
-- ════════════════════════════════════════════════════════════════
ALTER TABLE authors ADD COLUMN IF NOT EXISTS short_name varchar(120);
ALTER TABLE authors ADD COLUMN IF NOT EXISTS slug       varchar(160);
ALTER TABLE authors ADD COLUMN IF NOT EXISTS photo_url  text;
ALTER TABLE authors ADD COLUMN IF NOT EXISTS alt_names  text;          -- এক লাইনে একটা বানান
ALTER TABLE authors ADD COLUMN IF NOT EXISTS is_popular boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS authors_slug_uq ON authors (lower(slug)) WHERE slug IS NOT NULL AND slug <> '';

ALTER TABLE publications ADD COLUMN IF NOT EXISTS short_name varchar(120);
ALTER TABLE publications ADD COLUMN IF NOT EXISTS slug       varchar(160);
ALTER TABLE publications ADD COLUMN IF NOT EXISTS logo_url   text;
ALTER TABLE publications ADD COLUMN IF NOT EXISTS bio        text;
ALTER TABLE publications ADD COLUMN IF NOT EXISTS email      varchar(150);
ALTER TABLE publications ADD COLUMN IF NOT EXISTS website    varchar(200);
ALTER TABLE publications ADD COLUMN IF NOT EXISTS alt_names  text;
ALTER TABLE publications ADD COLUMN IF NOT EXISTS is_popular boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS publications_slug_uq ON publications (lower(slug)) WHERE slug IS NOT NULL AND slug <> '';
