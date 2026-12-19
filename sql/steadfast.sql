-- Steadfast কুরিয়ার: কোন বিল কবে পাঠানো হলো, ট্র্যাকিং কোড ও ডেলিভারির অবস্থা।
-- নতুন টেবিল শুধু; আগের কোনো হিসাব বদলায় না। দুবার চালালেও ক্ষতি নেই।
BEGIN;

CREATE TABLE IF NOT EXISTS courier_parcels (
  id              serial PRIMARY KEY,
  sale_id         integer NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  provider        varchar(20) NOT NULL DEFAULT 'steadfast',
  invoice         varchar(100) NOT NULL UNIQUE,      -- Steadfast-এ পাঠানো নম্বর (একই নম্বর দুবার নেয় না)
  consignment_id  bigint UNIQUE,
  tracking_code   varchar(60),
  cod_amount      numeric(14, 2) NOT NULL DEFAULT 0,
  recipient_name  varchar(100),
  recipient_phone varchar(40),
  recipient_address text,
  note            text,
  status          varchar(60) NOT NULL DEFAULT 'booking', -- booking / failed / check / Steadfast-এর অবস্থা
  message         text,                                  -- বুক না হলে কারণ
  status_at       timestamptz,                           -- শেষ কবে অবস্থা জানা গেল
  hook_at         timestamptz,                           -- Steadfast-এর webhook-এ শেষ খবরের সময় (পুরোনো খবর এলে উপেক্ষা)
  created_by      integer REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE courier_parcels ADD COLUMN IF NOT EXISTS hook_at timestamptz;
CREATE INDEX IF NOT EXISTS courier_parcels_sale_idx ON courier_parcels (sale_id);
CREATE INDEX IF NOT EXISTS courier_parcels_status_idx ON courier_parcels (status, created_at DESC);

COMMIT;

SELECT (SELECT count(*) FROM information_schema.tables WHERE table_name = 'courier_parcels') AS table_1;
