-- পারমিশন ভাগ: আগের "যোগ/এডিট/ডিলিট" এখন নতুন যোগ (.create), এডিট (.edit), ডিলিট (.delete) আলাদা।
-- নতুন কোডগুলো বসায়, আর যে রোলের আগে .edit ছিল তাকে .create ও .delete দেয় — যাতে কারও আগের কাজ আটকে না যায়।
-- কোডগুলো আগে থেকেই বসানো থাকলে কিছুই বদলায় না (রোলে আপনার করা বাছাই অক্ষত)। বারবার চালালেও সমস্যা নেই।
WITH added AS (
  INSERT INTO function_codes (code, module, name_en, name_bn) VALUES
    ('companies.create', 'config', 'Company Hierarchy — add', 'কোম্পানি — নতুন যোগ'),
    ('companies.delete', 'config', 'Company Hierarchy — delete', 'কোম্পানি — ডিলিট'),
    ('warehouses.create', 'config', 'Warehouses — add', 'ওয়্যারহাউস — নতুন যোগ'),
    ('warehouses.delete', 'config', 'Warehouses — delete', 'ওয়্যারহাউস — ডিলিট'),
    ('item-categories.create', 'config', 'Item Category — add', 'আইটেম ক্যাটাগরি — নতুন যোগ'),
    ('item-categories.delete', 'config', 'Item Category — delete', 'আইটেম ক্যাটাগরি — ডিলিট'),
    ('authors.create', 'config', 'Authors — add', 'লেখক — নতুন যোগ'),
    ('authors.delete', 'config', 'Authors — delete', 'লেখক — ডিলিট'),
    ('publications.create', 'config', 'Publications — add', 'প্রকাশনী — নতুন যোগ'),
    ('publications.delete', 'config', 'Publications — delete', 'প্রকাশনী — ডিলিট'),
    ('items.create', 'accounting', 'Items — add', 'আইটেম — নতুন যোগ'),
    ('items.delete', 'accounting', 'Items — delete', 'আইটেম — ডিলিট'),
    ('customers.create', 'accounting', 'Customers — add', 'কাস্টমার — নতুন যোগ'),
    ('customers.delete', 'accounting', 'Customers — delete', 'কাস্টমার — ডিলিট'),
    ('suppliers.create', 'accounting', 'Suppliers — add', 'সাপ্লায়ার — নতুন যোগ'),
    ('suppliers.delete', 'accounting', 'Suppliers — delete', 'সাপ্লায়ার — ডিলিট'),
    ('accounts.create', 'accounting', 'Chart of Accounts — add', 'হিসাবের খাত — নতুন যোগ'),
    ('accounts.delete', 'accounting', 'Chart of Accounts — delete', 'হিসাবের খাত — ডিলিট')
  ON CONFLICT (code) DO NOTHING RETURNING code
)
INSERT INTO role_functions (role_id, function_code)
SELECT rf.role_id, v.code
FROM added v
JOIN role_functions rf ON rf.function_code = regexp_replace(v.code, '\.(create|delete)$', '.edit')
ON CONFLICT DO NOTHING;

SELECT code FROM function_codes WHERE code ~ '\.(create|delete)$' ORDER BY code;
