-- বইমেলা: মেলার অস্থায়ী গুদাম, শেষে বাকি বই গোনা, খরচ মেলার নামে।
-- একবার চালালেই হবে; আবার চালালেও ক্ষতি নেই।
create table if not exists fairs (
  id serial primary key,
  name text not null,
  place text,
  start_date date not null,
  end_date date,
  manager text,
  note text,
  warehouse_id integer not null references warehouses(id),
  home_warehouse_id integer not null references warehouses(id),
  discount_pct numeric(5,2) not null default 0,
  status text not null default 'open' check (status in ('open', 'closed')),
  return_transfer_id integer,
  gift_adjust_id integer,
  sale_id integer,
  expected numeric(14,2),
  received numeric(14,2),
  closed_at timestamptz,
  closed_by integer references users(id),
  created_by integer references users(id),
  created_at timestamptz not null default now()
);

-- মেলা শেষে গোনা: প্রত্যেক গণনাকারীর নিজের সংখ্যা (ret = ফেরত আসা বই, gift = সৌজন্য বা নষ্ট)
create table if not exists fair_counts (
  id serial primary key,
  fair_id integer not null references fairs(id) on delete cascade,
  item_id integer not null references items(id),
  barcode varchar(64) not null default '',
  kind text not null default 'ret' check (kind in ('ret', 'gift')),
  user_id integer not null references users(id),
  qty numeric(14,3) not null default 0,
  updated_at timestamptz not null default now(),
  unique (fair_id, item_id, barcode, kind, user_id)
);
create index if not exists fair_counts_fair on fair_counts (fair_id);

-- খরচ কোন মেলার
alter table vouchers add column if not exists fair_id integer references fairs(id) on delete set null;
create index if not exists vouchers_fair on vouchers (fair_id) where fair_id is not null;

-- যাচাই: ok_3 = 3 হলে ঠিক আছে
select (select count(*) from information_schema.tables where table_name in ('fairs', 'fair_counts'))
     + (select count(*) from information_schema.columns where table_name = 'vouchers' and column_name = 'fair_id') as ok_3;
