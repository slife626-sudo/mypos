-- ক্রয় ও ভাউচারের (খরচ, পরিশোধ ইত্যাদি) সাথে বিল/রশিদের ছবি। একবার চালালেই হবে; আবার চালালেও ক্ষতি নেই।
create table if not exists doc_attachments (
  id serial primary key,
  ref_type text not null check (ref_type in ('purchase', 'voucher')),
  ref_id integer not null,
  url text not null,
  name text,
  size integer,
  created_by integer references users(id),
  created_at timestamptz not null default now()
);
create index if not exists doc_attachments_ref on doc_attachments (ref_type, ref_id);

-- যাচাই: table_1 = 1 হলে ঠিক আছে
select count(*) as table_1 from information_schema.tables where table_name = 'doc_attachments';
