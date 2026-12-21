-- বইমেলা: ছাড় প্রাইস লিস্টের ক্যাটাগরি অনুযায়ী (প্রতিটা বইয়ের নিজের %)। একবার চালালেই হবে।
alter table fairs add column if not exists price_tier text;

-- যাচাই: col_1 = 1 হলে ঠিক আছে
select count(*) as col_1 from information_schema.columns where table_name = 'fairs' and column_name = 'price_tier';
