-- বইয়ের রিভিউ ও রেটিং। ERP থেকে অনুমোদন দিলে তবেই ওয়েবসাইটে দেখায়। বারবার চালালেও সমস্যা নেই।
CREATE TABLE IF NOT EXISTS product_reviews (
  id          serial PRIMARY KEY,
  item_id     integer NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  name        varchar(100) NOT NULL,
  phone       varchar(20),
  rating      smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body        text NOT NULL,
  status      varchar(12) NOT NULL DEFAULT 'pending',   -- pending | approved | hidden
  reply       text,                                      -- দোকানের উত্তর (ঐচ্ছিক)
  created_at  timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz
);
CREATE INDEX IF NOT EXISTS product_reviews_item_idx ON product_reviews (item_id, status);
CREATE INDEX IF NOT EXISTS product_reviews_status_idx ON product_reviews (status, created_at DESC);
