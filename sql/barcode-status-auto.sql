-- বারকোডের স্ট্যাটাস নিজে থেকে: স্টক এলে STOCK-OUT/PRE-ORDER/UPCOMING (প্রকাশিতব্য) → LIVE, স্টক শেষ হলে LIVE → STOCK-OUT।
-- CLOSED কখনো বদলায় না। বিক্রয়, ক্রয়, ট্রান্সফার, সমন্বয়, ফেরত — সব জায়গার স্টক বদলেই কাজ করে।
-- বারবার চালালেও সমস্যা নেই। (এখনকার সব বারকোড একবারে মিলিয়ে নিতে আলাদা ফাইল: barcode-status-sync-now.sql)

CREATE INDEX IF NOT EXISTS stock_movements_item_bc_idx ON stock_movements (item_id, barcode);

CREATE OR REPLACE FUNCTION sync_variant_status(p_item integer, p_bc varchar) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE q numeric;
BEGIN
  IF p_item IS NULL OR p_bc IS NULL OR p_bc = '' THEN RETURN; END IF;
  SELECT coalesce(sum(qty), 0) INTO q FROM stock_movements WHERE item_id = p_item AND barcode = p_bc;
  UPDATE item_variants
     SET status = CASE WHEN q > 0 THEN 'LIVE' ELSE 'STOCK-OUT' END
   WHERE item_id = p_item AND barcode = p_bc
     AND ((q > 0 AND status IN ('STOCK-OUT', 'PRE-ORDER', 'UPCOMING')) OR (q <= 0 AND status = 'LIVE'));
END $$;

CREATE OR REPLACE FUNCTION trg_stock_variant_status() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM sync_variant_status(NEW.item_id, NEW.barcode);
  END IF;
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND (OLD.item_id, coalesce(OLD.barcode, '')) IS DISTINCT FROM (NEW.item_id, coalesce(NEW.barcode, ''))) THEN
    PERFORM sync_variant_status(OLD.item_id, OLD.barcode);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS stock_variant_status ON stock_movements;
CREATE TRIGGER stock_variant_status
AFTER INSERT OR UPDATE OR DELETE ON stock_movements
FOR EACH ROW EXECUTE FUNCTION trg_stock_variant_status();
