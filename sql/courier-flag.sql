-- "কুরিয়ারে যাবে" চিহ্ন: শুধু এই চিহ্ন দেওয়া বিলই কুরিয়ারের "বুক বাকি"-তে আসবে।
-- একবার চালালেই হবে; আবার চালালেও ক্ষতি নেই।
alter table sales add column if not exists courier boolean;

-- আগের বিল: যেগুলো আগেই কুরিয়ারে বুক হয়েছে, আর গত ৩০ দিনের যেগুলোতে আলাদা শিপিং ঠিকানা দেওয়া
update sales s set courier = true
where s.courier is null and s.status = 'posted'
  and (
    (to_regclass('public.courier_parcels') is not null and exists (select 1 from courier_parcels p where p.sale_id = s.id))
    or (s.doc_date >= current_date - 30 and (coalesce(s.ship_address, '') <> '' or coalesce(s.ship_name, '') <> '' or coalesce(s.ship_phone, '') <> ''))
  );

-- যাচাই: col_1 = 1 হলে ঠিক আছে
select (select count(*) from information_schema.columns where table_name = 'sales' and column_name = 'courier') as col_1,
       (select count(*) from sales where courier) as courier_bills;
