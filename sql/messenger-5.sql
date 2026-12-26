-- চ্যাট: "পরে মনে করান" ও রিপোর্ট (messenger.sql থেকে messenger-4.sql আগে চালানো থাকতে হবে)।
-- একবার চালালেই হবে; আবার চালালেও ক্ষতি নেই।
alter table chats add column if not exists remind_at timestamptz;
alter table chats add column if not exists remind_note text;
create index if not exists chats_remind_idx on chats (remind_at) where remind_at is not null;
-- কোন কর্মচারী চ্যাট থেকে অর্ডারটা নিয়েছেন
alter table chat_orders add column if not exists created_by integer;
update chat_orders o set created_by = m.sent_by from chat_messages m
where o.created_by is null and m.chat_id = o.chat_id and m.dir = 'note' and m.body like 'অর্ডারের ড্রাফট D-' || o.draft_id || ' %';
create index if not exists chat_messages_at_idx on chat_messages (at);

-- যাচাই: ok_3 = 3 হলে ঠিক আছে
select count(*) as ok_3 from information_schema.columns
where table_schema = 'public' and ((table_name = 'chats' and column_name in ('remind_at', 'remind_note')) or (table_name = 'chat_orders' and column_name = 'created_by'));
