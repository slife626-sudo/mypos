-- লেনদেন পেইজ থেকে এডিট/মুছে ফেলা: অনুমতি ও মুছলে হিসাব পরিষ্কারের ট্রিগার
-- Neon SQL Editor-এ একবার চালান

INSERT INTO "function_codes" ("code", "module", "name_en", "name_bn") VALUES
  ('transactions.manage', 'accounting', 'Transactions — edit / delete', 'লেনদেন — এডিট / মুছে ফেলা')
ON CONFLICT ("code") DO UPDATE SET "module" = EXCLUDED."module", "name_en" = EXCLUDED."name_en", "name_bn" = EXCLUDED."name_bn";

INSERT INTO "role_functions" ("role_id", "function_code")
SELECT r."id", 'transactions.manage' FROM "roles" r WHERE r."name" = 'Administrator'
ON CONFLICT DO NOTHING;

-- ফেরত বা স্টক সমন্বয় মুছলে তার জার্নাল এন্ট্রিও মুছে যায়
CREATE OR REPLACE FUNCTION trg_clear_doc() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM je_clear(CASE TG_TABLE_NAME
    WHEN 'sale_returns' THEN 'sale_return'
    WHEN 'purchase_returns' THEN 'purchase_return'
    WHEN 'stock_adjustments' THEN 'adjust' END, OLD.id);
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sale_returns', 'purchase_returns', 'stock_adjustments'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_clear_trg', t);
    EXECUTE format('CREATE TRIGGER %I AFTER DELETE ON %I FOR EACH ROW EXECUTE FUNCTION trg_clear_doc()', t || '_clear_trg', t);
  END LOOP;
END $$;

SELECT 'লেনদেন এডিট/মুছে ফেলা সম্পন্ন' AS status;
