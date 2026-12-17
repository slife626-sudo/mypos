import type { PoolClient } from "pg";
import type { Sheet } from "./xlsx";

/** মানুষের পড়ার জন্য Excel: সিস্টেম বন্ধ থাকলেও কার কাছে কত বাকি, কোন বই কত আছে দেখা যায় */
const NM = (a: string) => `coalesce(nullif(${a}.name_bn, ''), ${a}.name)`;
const KIND = `case v.kind when 'receive' then 'আদায়' when 'payment' then 'পরিশোধ' when 'expense' then 'খরচ' when 'income' then 'অন্যান্য আয়' when 'collect_discount' then 'আদায়ে ছাড়'
  when 'commission' then 'সাপ্লায়ার কমিশন' when 'transfer' then 'ক্যাশ/ব্যাংক ট্রান্সফার' when 'loan_take' then 'ঋণ নেওয়া' when 'loan_repay' then 'ঋণ শোধ' when 'loan_give' then 'ঋণ দেওয়া'
  when 'loan_collect' then 'ঋণ ফেরত পাওয়া' when 'refund_customer' then 'কাস্টমারকে ফেরত' when 'refund_supplier' then 'সাপ্লায়ার থেকে ফেরত' when 'writeoff' then 'রাইট-অফ' else v.kind end`;
const ST = (a: string) => `case ${a}.status when 'posted' then 'ঠিক আছে' when 'void' then 'বাতিল' when 'draft' then 'খসড়া' else ${a}.status end`;
const DOC = (p: string, a: string) => `coalesce(nullif(${a}.legacy_no, ''), '${p}-' || lpad(${a}.id::text, 6, '0'))`;
const PARTY = (kind: "customer" | "supplier", dir: string) => `
  select p.name, p.phone, p.address, coalesce(b.bal, 0), b.last::text, p.code, p.email
  from ${kind}s p left join (select l.party_id, sum(${dir}) as bal, max(e.doc_date) as last from journal_lines l join journal_entries e on e.id = l.entry_id where l.party_type = '${kind}' group by 1) b on b.party_id = p.id
  order by coalesce(b.bal, 0) desc, p.name`;

/** [শিট, কলাম (n = সংখ্যা), চওড়া, প্রশ্ন] */
const DEFS: [string, [string, "n" | "t", number][], string][] = [
  [
    "বই ও স্টক",
    [["কোড", "t", 12], ["নাম", "t", 40], ["লেখক", "t", 26], ["প্রকাশনী", "t", 22], ["ক্যাটাগরি", "t", 22], ["স্টক", "n", 10], ["ক্রয়মূল্য", "n", 12], ["বিক্রয়মূল্য", "n", 12], ["স্টকের দাম (ক্রয়মূল্যে)", "n", 20], ["ISBN", "t", 18], ["বারকোড", "t", 18], ["সক্রিয়", "t", 9]],
    `select i.sku, ${NM("i")}, ${NM("a")}, ${NM("p")}, ${NM("c")}, coalesce(s.q, 0), i.purchase_price, i.sale_price, round(greatest(coalesce(s.q, 0), 0) * coalesce(i.purchase_price, 0), 2), i.isbn, i.barcode, case when i.active then 'হ্যাঁ' else 'না' end
     from items i left join authors a on a.id = i.author_id left join publications p on p.id = i.publication_id left join item_categories c on c.id = i.category_id
     left join (select item_id, sum(qty) as q from stock_movements group by 1) s on s.item_id = i.id order by 2`,
  ],
  [
    "গুদাম অনুযায়ী স্টক",
    [["গুদাম", "t", 24], ["কোড", "t", 12], ["নাম", "t", 40], ["বারকোড", "t", 18], ["স্টক", "n", 10]],
    `select ${NM("w")}, i.sku, ${NM("i")}, m.barcode, sum(m.qty) from stock_movements m join warehouses w on w.id = m.warehouse_id join items i on i.id = m.item_id
     group by w.id, i.id, m.barcode having sum(m.qty) <> 0 order by 1, 3`,
  ],
  ["কাস্টমার ও বাকি", [["নাম", "t", 32], ["মোবাইল", "t", 18], ["ঠিকানা", "t", 40], ["বাকি (বিয়োগ হলে অগ্রিম)", "n", 24], ["শেষ লেনদেন", "t", 14], ["কোড", "t", 12], ["ইমেইল", "t", 24]], PARTY("customer", "l.debit - l.credit")],
  ["সাপ্লায়ার ও দেনা", [["নাম", "t", 32], ["মোবাইল", "t", 18], ["ঠিকানা", "t", 40], ["দিতে হবে (বিয়োগ হলে অগ্রিম)", "n", 26], ["শেষ লেনদেন", "t", 14], ["কোড", "t", 12], ["ইমেইল", "t", 24]], PARTY("supplier", "l.credit - l.debit")],
  [
    "বিক্রি",
    [["নম্বর", "t", 16], ["তারিখ", "t", 12], ["কাস্টমার", "t", 30], ["মোবাইল", "t", 18], ["মোট", "n", 12], ["ছাড়", "n", 10], ["জমা", "n", 12], ["অবস্থা", "t", 12], ["গুদাম", "t", 20], ["মন্তব্য", "t", 30]],
    `select ${DOC("INV", "s")}, s.doc_date::text, coalesce(c.name, s.ship_name), coalesce(c.phone, s.ship_phone), s.total, s.discount, s.paid, ${ST("s")}, ${NM("w")}, s.note
     from sales s left join customers c on c.id = s.customer_id left join warehouses w on w.id = s.warehouse_id order by s.doc_date desc, s.id desc`,
  ],
  [
    "বিক্রির বই",
    [["বিক্রির নম্বর", "t", 16], ["তারিখ", "t", 12], ["কোড", "t", 12], ["বই", "t", 40], ["পরিমাণ", "n", 10], ["দর", "n", 10], ["ছাড়", "n", 10], ["মোট", "n", 12]],
    `select ${DOC("INV", "s")}, s.doc_date::text, i.sku, ${NM("i")}, l.qty, l.unit_price, l.discount, l.line_total from sale_lines l join sales s on s.id = l.sale_id join items i on i.id = l.item_id order by s.doc_date desc, s.id desc, l.id`,
  ],
  [
    "ক্রয়",
    [["নম্বর", "t", 16], ["তারিখ", "t", 12], ["সাপ্লায়ার", "t", 30], ["তাদের বিল নং", "t", 16], ["মোট", "n", 12], ["ছাড়", "n", 10], ["পরিশোধ", "n", 12], ["অবস্থা", "t", 12], ["মন্তব্য", "t", 30]],
    `select ${DOC("PUR", "s")}, s.doc_date::text, c.name, s.supplier_ref, s.total, s.discount, s.paid, ${ST("s")}, s.note from purchases s left join suppliers c on c.id = s.supplier_id order by s.doc_date desc, s.id desc`,
  ],
  [
    "ক্রয়ের বই",
    [["ক্রয়ের নম্বর", "t", 16], ["তারিখ", "t", 12], ["কোড", "t", 12], ["বই", "t", 40], ["পরিমাণ", "n", 10], ["দর", "n", 10], ["ছাড়", "n", 10], ["মোট", "n", 12]],
    `select ${DOC("PUR", "s")}, s.doc_date::text, i.sku, ${NM("i")}, l.qty, l.unit_price, l.discount, l.line_total from purchase_lines l join purchases s on s.id = l.purchase_id join items i on i.id = l.item_id order by s.doc_date desc, s.id desc, l.id`,
  ],
  [
    "টাকা আদায়, পরিশোধ, খরচ",
    [["ভাউচার", "n", 10], ["তারিখ", "t", 12], ["ধরন", "t", 22], ["টাকা", "n", 12], ["ক্যাশ/ব্যাংক", "t", 22], ["কার সাথে / খাত", "t", 30], ["অবস্থা", "t", 12], ["মন্তব্য", "t", 36]],
    `select v.id, v.doc_date::text, ${KIND}, v.amount, ${NM("a")}, coalesce(cu.name, su.name, ${NM("k")}), ${ST("v")}, v.note
     from vouchers v left join accounts a on a.id = v.account_id left join accounts k on k.id = v.counter_account_id
     left join customers cu on v.party_type = 'customer' and cu.id = v.party_id left join suppliers su on v.party_type = 'supplier' and su.id = v.party_id order by v.doc_date desc, v.id desc`,
  ],
  [
    "হিসাবের খাত",
    [["কোড", "t", 12], ["খাত", "t", 34], ["ধরন", "t", 14], ["ব্যালান্স (ডেবিট - ক্রেডিট)", "n", 24]],
    `select a.code, ${NM("a")}, case a.type when 'asset' then 'সম্পদ' when 'liability' then 'দায়' when 'equity' then 'মূলধন' when 'income' then 'আয়' when 'expense' then 'খরচ' else a.type::text end, coalesce(sum(l.debit - l.credit), 0)
     from accounts a left join journal_lines l on l.account_id = a.id group by a.id order by a.code`,
  ],
];

export async function bookSheets(c: PoolClient): Promise<Sheet[]> {
  const out: Sheet[] = [];
  for (const [name, cols, q] of DEFS) {
    const r = await c.query({ text: q, rowMode: "array" });
    out.push({
      name,
      head: cols.map((x) => x[0]),
      width: cols.map((x) => x[2]),
      rows: (r.rows as (string | null)[][]).map((v) => v.map((x, k) => (x === null ? null : cols[k][1] === "n" ? Number(x) : x))),
    });
  }
  return out;
}
