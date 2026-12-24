-- চ্যাটের চ্যানেল: "যুক্ত করুন" বোতাম দিয়ে জোড়া Facebook পেইজ (messenger.sql আগে চালানো থাকতে হবে)।
-- একবার চালালেই হবে; আবার চালালেও ক্ষতি নেই।
create table if not exists chat_channels (
  id serial primary key,
  channel text not null default 'messenger' check (channel in ('messenger', 'whatsapp', 'instagram')),
  page_id text not null,
  name text not null,
  -- টোকেন তালা দেওয়া (এনক্রিপ্ট করা) অবস্থায় থাকে, খোলা অবস্থায় কখনো নয়
  token_enc text,
  status text not null default 'off' check (status in ('on', 'off')),
  error text,
  connected_by integer references users(id) on delete set null,
  connected_at timestamptz,
  created_at timestamptz not null default now(),
  unique (channel, page_id)
);

-- যাচাই: ok_1 = 1 হলে ঠিক আছে
select count(*) as ok_1 from information_schema.tables where table_schema = 'public' and table_name = 'chat_channels';
