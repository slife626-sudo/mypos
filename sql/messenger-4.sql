-- চ্যাট ইনবক্সে WhatsApp (messenger.sql ও messenger-2.sql আগে চালানো থাকতে হবে)।
-- একবার চালালেই হবে; আবার চালালেও ক্ষতি নেই।
-- কাস্টমারের মোবাইল: WhatsApp থেকে আসে। কেউ নম্বর লুকিয়ে রাখলে খালি থাকে
alter table chats add column if not exists phone text;
create index if not exists chats_phone_idx on chats (channel, page_id, phone);
-- WhatsApp Business Account ID
alter table chat_channels add column if not exists waba_id text;

-- যাচাই: ok_2 = 2 হলে ঠিক আছে
select count(*) as ok_2 from information_schema.columns
where table_schema = 'public' and ((table_name = 'chats' and column_name = 'phone') or (table_name = 'chat_channels' and column_name = 'waba_id'));
