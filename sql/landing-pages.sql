-- ল্যান্ডিং পেইজ জেনারেটর: পেইজ আর নিজের বানানো লেআউট
-- campaigns.sql-এর পরে চালাবেন। বারবার চালালেও সমস্যা নেই (আগের পেইজ মুছবে না)।

-- ১) ল্যান্ডিং পেইজ — ওয়েবসাইটে /lp/<slug>
CREATE TABLE IF NOT EXISTS web_landing_pages (
  id            serial PRIMARY KEY,
  title         varchar(150) NOT NULL,
  slug          varchar(120) NOT NULL UNIQUE,
  draft         jsonb        NOT NULL,              -- বিল্ডারে যা সাজানো হচ্ছে
  live          jsonb,                              -- "পাবলিশ" করা কপি; NULL = এখনো পাবলিশ হয়নি
  active        boolean      NOT NULL DEFAULT true, -- বন্ধ করলে ওয়েবসাইটে খোলে না
  rev           integer      NOT NULL DEFAULT 1,    -- দুইজন একসাথে এডিট করলে ধরার জন্য
  views         integer      NOT NULL DEFAULT 0,
  orders        integer      NOT NULL DEFAULT 0,
  published_at  timestamptz,
  created_at    timestamptz  NOT NULL DEFAULT now(),
  updated_at    timestamptz  NOT NULL DEFAULT now()
);

-- ২) "আমার লেআউট" — নিজের বানানো সেকশন বা পুরো পেইজ, পরে যেকোনো পেইজে আবার ব্যবহার
CREATE TABLE IF NOT EXISTS web_landing_layouts (
  id          serial PRIMARY KEY,
  name        varchar(120) NOT NULL,
  kind        varchar(10)  NOT NULL DEFAULT 'section', -- section | page
  data        jsonb        NOT NULL,
  created_at  timestamptz  NOT NULL DEFAULT now()
);

SELECT count(*) AS landing_pages FROM web_landing_pages;
