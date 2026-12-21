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
  price_tier text,
  status text not null default 'open' check (status in ('open', 'closed')),
  return_transfer_id integer,
  gift_adjust_id integer,
  damage_adjust_id integer,
  customer_id integer references customers(id),
  sale_id integer,
  expected numeric(14,2),
  received numeric(14,2),
  closed_at timestamptz,
  closed_by integer references users(id),
  created_by integer references users(id),
  created_at timestamptz not null default now()
);

-- মেলা শেষে গোনা: প্রত্যেক গণনাকারীর নিজের সংখ্যা (ret = ফেরত আসা বই, gift = সৌজন্য কপি, damage = নষ্ট)
create table if not exists fair_counts (
  id serial primary key,
  fair_id integer not null references fairs(id) on delete cascade,
  item_id integer not null references items(id),
  barcode varchar(64) not null default '',
  kind text not null default 'ret' check (kind in ('ret', 'gift', 'damage')),
  user_id integer not null references users(id),
  qty numeric(14,3) not null default 0,
  updated_at timestamptz not null default now(),
  unique (fair_id, item_id, barcode, kind, user_id)
);
create index if not exists fair_counts_fair on fair_counts (fair_id);

-- সৌজন্য কপি প্রচার খরচে যায়: হিসাবের খাত, আর স্টক সমন্বয়ের হিসাবে "promo" ধরন
do $$
declare c text; src text;
begin
  if not exists (select 1 from accounts where sys_key = 'promo') then
    select x::text into c from generate_series(6060, 6089) x where not exists (select 1 from accounts where code = x::text) limit 1;
    insert into accounts (code, name, name_bn, type, sys_key) values (coalesce(c, 'PROMO'), 'Promotion / complimentary copies', 'প্রচার / সৌজন্য কপি', 'expense', 'promo');
  end if;
  select pg_get_functiondef('post_adjustment(integer)'::regprocedure) into src;
  if position('acct(''promo'')' in src) = 0 then
    if position('ELSE acct(''inv_adjust'')' in src) > 0 then
      execute replace(src, 'ELSE acct(''inv_adjust'')', 'WHEN a.kind = ''promo'' THEN acct(''promo'') ELSE acct(''inv_adjust'')');
    else
      raise notice 'post_adjustment-এ promo বসানো যায়নি; সৌজন্য কপি স্টক সমন্বয় খাতে যাবে';
    end if;
  end if;
end $$;

alter table fairs add column if not exists price_tier text;

-- খরচ কোন মেলার
alter table vouchers add column if not exists fair_id integer references fairs(id) on delete set null;
create index if not exists vouchers_fair on vouchers (fair_id) where fair_id is not null;

-- যাচাই: ok_5 = 5 হলে ঠিক আছে
select (select count(*) from information_schema.tables where table_name in ('fairs', 'fair_counts'))
     + (select count(*) from information_schema.columns where table_name = 'vouchers' and column_name = 'fair_id')
     + (select count(*) from accounts where sys_key = 'promo')
     + (select count(*) from pg_proc where proname = 'post_adjustment' and prosrc like '%promo%') as ok_5;
