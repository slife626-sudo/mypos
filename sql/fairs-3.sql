-- বইমেলায় বই পাঠানোর তালিকা: আগে খসড়া, যাচাই করে চূড়ান্ত, তারপর পাঠানো।
-- একবার চালালেই হবে; আবার চালালেও ক্ষতি নেই।
create table if not exists fair_lists (
  id serial primary key,
  fair_id integer not null references fairs(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'final', 'sent', 'cancelled')),
  note text,
  -- [{ "itemId": 1, "barcode": "...", "qty": "3", "condition": "good" }]
  lines jsonb not null default '[]'::jsonb,
  created_by integer references users(id),
  created_at timestamptz not null default now(),
  updated_by integer references users(id),
  updated_at timestamptz not null default now(),
  final_by integer references users(id),
  final_at timestamptz,
  sent_by integer references users(id),
  sent_at timestamptz,
  transfer_id integer references transfers(id)
);
create index if not exists fair_lists_fair_idx on fair_lists (fair_id);

-- যাচাই: ok_1 = 1 হলে ঠিক আছে
select count(*) as ok_1 from information_schema.tables where table_name = 'fair_lists';
