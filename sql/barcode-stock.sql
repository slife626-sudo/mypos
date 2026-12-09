-- ════════════════════════════════════════════════════════════════
--  বারকোড ধরে আলাদা স্টক (একই বইয়ের হার্ডকভার / নতুন দাম ইত্যাদি)
--  প্রতিটা স্টক মুভমেন্ট আর লেনদেনের লাইনে কোন বারকোডের কপি — তা লেখা থাকবে।
--  আগের সব স্টক বইয়ের বর্তমান মূল বারকোডে ধরা হয়।
--  বারবার চালালেও সমস্যা নেই।
-- ════════════════════════════════════════════════════════════════
ALTER TABLE stock_movements        ADD COLUMN IF NOT EXISTS barcode varchar(64);
ALTER TABLE sale_lines             ADD COLUMN IF NOT EXISTS barcode varchar(64);
ALTER TABLE purchase_lines         ADD COLUMN IF NOT EXISTS barcode varchar(64);
ALTER TABLE transfer_lines         ADD COLUMN IF NOT EXISTS barcode varchar(64);
ALTER TABLE stock_adjustment_lines ADD COLUMN IF NOT EXISTS barcode varchar(64);

-- আগের লেনদেন: বইয়ের মূল বারকোড (যাদের বারকোড নেই তারা খালিই থাকে)
UPDATE stock_movements m SET barcode = i.barcode FROM items i
 WHERE m.item_id = i.id AND m.barcode IS NULL AND i.barcode IS NOT NULL AND i.barcode <> '';
UPDATE sale_lines l SET barcode = i.barcode FROM items i
 WHERE l.item_id = i.id AND l.barcode IS NULL AND i.barcode IS NOT NULL AND i.barcode <> '';
UPDATE purchase_lines l SET barcode = i.barcode FROM items i
 WHERE l.item_id = i.id AND l.barcode IS NULL AND i.barcode IS NOT NULL AND i.barcode <> '';
UPDATE transfer_lines l SET barcode = i.barcode FROM items i
 WHERE l.item_id = i.id AND l.barcode IS NULL AND i.barcode IS NOT NULL AND i.barcode <> '';
UPDATE stock_adjustment_lines l SET barcode = i.barcode FROM items i
 WHERE l.item_id = i.id AND l.barcode IS NULL AND i.barcode IS NOT NULL AND i.barcode <> '';

CREATE INDEX IF NOT EXISTS stock_movements_item_wh_bc_idx ON stock_movements (item_id, warehouse_id, barcode);

-- যাচাই: কত সারিতে বারকোড বসল
SELECT count(*) FILTER (WHERE barcode IS NOT NULL) AS with_barcode, count(*) AS total FROM stock_movements;
