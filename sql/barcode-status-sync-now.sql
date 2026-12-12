-- একবার চালান: এখনকার স্টক দেখে সব বারকোডের স্ট্যাটাস মিলিয়ে নেওয়া।
-- স্টক আছে কিন্তু STOCK-OUT/PRE-ORDER/UPCOMING → LIVE; স্টক নেই কিন্তু LIVE → STOCK-OUT। CLOSED বদলায় না।
-- আগে দেখে নিতে (কিছু বদলায় না): নিচের SELECT-টা আলাদা চালান।
-- SELECT v.status AS এখন, CASE WHEN s.q > 0 THEN 'LIVE' ELSE 'STOCK-OUT' END AS হবে, count(*)
--   FROM item_variants v JOIN (SELECT v2.id, coalesce((SELECT sum(m.qty) FROM stock_movements m WHERE m.item_id = v2.item_id AND m.barcode = v2.barcode), 0) AS q FROM item_variants v2) s ON s.id = v.id
--  WHERE (s.q > 0 AND v.status IN ('STOCK-OUT', 'PRE-ORDER', 'UPCOMING')) OR (s.q <= 0 AND v.status = 'LIVE') GROUP BY 1, 2;

UPDATE item_variants v
   SET status = CASE WHEN s.q > 0 THEN 'LIVE' ELSE 'STOCK-OUT' END
  FROM (SELECT v2.id, coalesce((SELECT sum(m.qty) FROM stock_movements m WHERE m.item_id = v2.item_id AND m.barcode = v2.barcode), 0) AS q
          FROM item_variants v2) s
 WHERE s.id = v.id
   AND ((s.q > 0 AND v.status IN ('STOCK-OUT', 'PRE-ORDER', 'UPCOMING')) OR (s.q <= 0 AND v.status = 'LIVE'));
