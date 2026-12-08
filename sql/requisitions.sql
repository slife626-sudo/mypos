-- ════════════════════════════════════════════════════════════════
--  রিকুইজিশন (চাহিদাপত্র): এক শাখা আরেক শাখার কাছে বই চায়।
--  যে শাখার কাছে চাওয়া হলো সে "পাঠান" চাপলে সাধারণ ওয়্যারহাউস ট্রান্সফার তৈরি হয়
--  (transfers.requisition_id দিয়ে যুক্ত) — গ্রহণ (Receive) আগের মতোই।
--  কত পাঠানো / গৃহীত হলো তা ট্রান্সফার থেকেই হিসাব হয়, আলাদা করে লেখা হয় না।
--  বারবার চালালেও সমস্যা নেই।
-- ════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS requisitions (
  id                  serial PRIMARY KEY,
  doc_date            date NOT NULL,
  req_warehouse_id    integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,  -- যে শাখা চাইছে
  supply_warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,  -- যার কাছে চাওয়া
  needed_by           date,
  priority            varchar(10) NOT NULL DEFAULT 'normal',   -- normal | urgent
  note                text,
  status              varchar(12) NOT NULL DEFAULT 'open',     -- open | rejected | cancelled | closed
  decided_by          integer REFERENCES users(id) ON DELETE SET NULL,
  decided_at          timestamptz,
  decide_note         text,
  created_by          integer REFERENCES users(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT requisitions_wh_chk CHECK (req_warehouse_id <> supply_warehouse_id)
);
CREATE INDEX IF NOT EXISTS requisitions_date_idx   ON requisitions (doc_date);
CREATE INDEX IF NOT EXISTS requisitions_req_idx    ON requisitions (req_warehouse_id);
CREATE INDEX IF NOT EXISTS requisitions_supply_idx ON requisitions (supply_warehouse_id);
CREATE INDEX IF NOT EXISTS requisitions_status_idx ON requisitions (status);

CREATE TABLE IF NOT EXISTS requisition_lines (
  id             serial PRIMARY KEY,
  requisition_id integer NOT NULL REFERENCES requisitions(id) ON DELETE CASCADE,
  item_id        integer NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  qty            numeric(12,3) NOT NULL CHECK (qty > 0),
  note           varchar(200)
);
CREATE INDEX IF NOT EXISTS requisition_lines_req_idx ON requisition_lines (requisition_id);

ALTER TABLE transfers ADD COLUMN IF NOT EXISTS requisition_id integer REFERENCES requisitions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS transfers_requisition_idx ON transfers (requisition_id) WHERE requisition_id IS NOT NULL;

-- অনুমতি
INSERT INTO "function_codes" ("code", "module", "name_en", "name_bn") VALUES
  ('requisitions.create',  'inventory', 'Requisitions — request books from another warehouse', 'রিকুইজিশন — অন্য শাখার কাছে বই চাওয়া'),
  ('requisitions.approve', 'inventory', 'Requisitions — send / reject incoming requests',       'রিকুইজিশন — আগত চাহিদা পাঠানো / প্রত্যাখ্যান')
ON CONFLICT ("code") DO UPDATE SET "module" = EXCLUDED."module", "name_en" = EXCLUDED."name_en", "name_bn" = EXCLUDED."name_bn";

-- যাদের ট্রান্সফার বা গ্রহণের অনুমতি আছে তাদের দুটোই দেওয়া হলো (পরে রোল থেকে বদলানো যাবে)
INSERT INTO "role_functions" ("role_id", "function_code")
SELECT DISTINCT rf."role_id", c.code
FROM "role_functions" rf CROSS JOIN (VALUES ('requisitions.create'), ('requisitions.approve')) AS c(code)
WHERE rf."function_code" IN ('transfers.manage', 'transfers.receive')
ON CONFLICT DO NOTHING;
