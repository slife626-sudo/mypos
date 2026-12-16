-- ════════════════════════════════════════════════════════════════
--  বই প্রোডাকশন, ৪র্থ অংশ: দরের আইটেম (কাগজ, ছাপা, লেমিনেশন, বাঁধাই… কোনটার কত দর)
--  production-3.sql চালানোর পরে এটা একবার চালান। বারবার চালালেও সমস্যা নেই, আগের লেখা বদলায় না।
-- ════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS production_rates (
  id serial PRIMARY KEY,
  name varchar(60) NOT NULL,
  -- ধরন: plate | paper | print | work | bind | other
  step varchar(6) NOT NULL,
  -- কোথায় লাগে: any | inner | cover
  place varchar(6) NOT NULL DEFAULT 'any',
  -- হিসাব: once | copy | k | forma | formak | ream
  basis varchar(6) NOT NULL DEFAULT 'copy',
  rate numeric(14, 4) NOT NULL DEFAULT 0 CHECK (rate >= 0),
  per numeric(10, 4) NOT NULL DEFAULT 0 CHECK (per >= 0),
  waste numeric(7, 4) NOT NULL DEFAULT 0 CHECK (waste >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT production_rates_step_chk CHECK (step IN ('plate', 'paper', 'print', 'work', 'bind', 'other')),
  CONSTRAINT production_rates_place_chk CHECK (place IN ('any', 'inner', 'cover')),
  CONSTRAINT production_rates_basis_chk CHECK (basis IN ('once', 'copy', 'k', 'forma', 'formak', 'ream'))
);

-- যাচাই: table_1 = 1 আসবে
SELECT count(*) AS table_1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = 'production_rates';
