-- পুরনো সিস্টেমের আইটেম ইমপোর্ট: পুরনো আইটেম কোড (যেমন WIL0001) আলাদা কলামে রাখা
-- Items → "পুরনো আইটেম ইমপোর্ট" পেইজ ব্যবহারের আগে Neon SQL Editor-এ একবার চালান

ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "legacy_code" varchar(64);
CREATE INDEX IF NOT EXISTS "items_legacy_code_idx" ON "items" ("legacy_code");

SELECT 'আইটেম ইমপোর্টের প্রস্তুতি সম্পন্ন' AS status;
