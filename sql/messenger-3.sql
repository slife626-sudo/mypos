-- চ্যাটের তৈরি উত্তর, লেবেল ও "চ্যাট থেকে অর্ডার" গোনা (messenger.sql ও messenger-2.sql আগে চালানো থাকতে হবে)।
-- একবার চালালেই হবে; আবার চালালেও ক্ষতি নেই।
create table if not exists chat_presets (
  id serial primary key,
  kind text not null check (kind in ('reply', 'label')),
  body text not null,
  created_at timestamptz not null default now(),
  unique (kind, body)
);
alter table chats add column if not exists labels integer[] not null default '{}';
create table if not exists chat_orders (
  draft_id integer primary key,
  chat_id integer references chats(id) on delete set null,
  total numeric(14, 2) not null default 0,
  created_at timestamptz not null default now()
);

-- শুরুর কয়েকটা; ERP থেকে বদলানো যায়। তালিকায় আগে থেকে কিছু থাকলে আর বসে না
insert into chat_presets (kind, body)
select v.kind, v.body from (values
  (1, 'reply', 'ওয়ালাইকুমুস সালাম। জি, বলুন।'),
  (2, 'reply', 'আপনার নাম, মোবাইল নম্বর ও পুরো ঠিকানা দিন।'),
  (3, 'reply', 'অর্ডারটা পেয়েছি, ধন্যবাদ।'),
  (4, 'reply', 'অসুবিধার জন্য দুঃখিত। দেখে একটু পরে জানাচ্ছি।'),
  (5, 'label', 'মাদ্রাসা বা প্রতিষ্ঠান'),
  (6, 'label', 'পাইকারি'),
  (7, 'label', 'নিয়মিত কাস্টমার'),
  (8, 'label', 'অভিযোগ')
) as v(n, kind, body)
where not exists (select 1 from chat_presets) order by v.n;

-- যাচাই: ok_3 = 3 হলে ঠিক আছে
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('chat_presets', 'chat_orders'))
     + (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'chats' and column_name = 'labels') as ok_3;
