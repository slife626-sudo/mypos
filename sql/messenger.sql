-- চ্যাট ইনবক্স (Messenger; পরে WhatsApp ও Instagram একই টেবিলে)।
-- একবার চালালেই হবে; আবার চালালেও ক্ষতি নেই।
create table if not exists chats (
  id serial primary key,
  channel text not null default 'messenger' check (channel in ('messenger', 'whatsapp', 'instagram')),
  page_id text not null,
  ext_id text not null,
  name text,
  customer_id integer references customers(id) on delete set null,
  assigned_to integer references users(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'done')),
  unread integer not null default 0,
  last_text text,
  last_dir text,
  last_at timestamptz,
  last_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (channel, page_id, ext_id)
);
create index if not exists chats_last_idx on chats (last_at desc);
create index if not exists chats_updated_idx on chats (updated_at desc);
create index if not exists chats_customer_idx on chats (customer_id);

create table if not exists chat_messages (
  id bigserial primary key,
  chat_id integer not null references chats(id) on delete cascade,
  -- Meta-র মেসেজ নম্বর: একই মেসেজ দুবার এলেও একবারই থাকে
  ext_id text unique,
  -- in = কাস্টমার, out = দোকান, note = শুধু আমাদের দেখার নোট
  dir text not null check (dir in ('in', 'out', 'note')),
  body text,
  atts jsonb not null default '[]'::jsonb,
  status text not null default 'sent' check (status in ('sending', 'sent', 'failed', 'check')),
  error text,
  sent_by integer references users(id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists chat_messages_chat_idx on chat_messages (chat_id, at desc);

-- অনুমতি: যারা বিক্রি এন্ট্রি দিতে পারেন তারা চ্যাটও পারবেন (রোলের পাতা থেকে বদলানো যায়)
with added as (
  insert into function_codes (code, module, name_en, name_bn) values ('chat.use', 'sale', 'Chat inbox', 'চ্যাট ইনবক্স')
  on conflict (code) do nothing returning code
)
insert into role_functions (role_id, function_code)
select distinct rf.role_id, a.code from added a join role_functions rf on rf.function_code = 'sales.create'
on conflict do nothing;

-- যাচাই: ok_3 = 3 হলে ঠিক আছে
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('chats', 'chat_messages'))
     + (select count(*) from function_codes where code = 'chat.use') as ok_3;
