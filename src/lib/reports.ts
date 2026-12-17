import { sql } from "drizzle-orm";
import { db } from "@/db";

/** সম্পদ ও খরচ ডেবিট-স্বভাবের; দায়, মূলধন ও আয় ক্রেডিট-স্বভাবের */
export const debitNature = (type: string) => type === "asset" || type === "expense";

export type AcctBal = { id: number; code: string; name: string; name_bn: string | null; type: string; sys_key: string | null; debit: number; credit: number };

/** খাতভিত্তিক মোট ডেবিট/ক্রেডিট — তারিখের সীমার মধ্যে (from না দিলে শুরু থেকে) */
export async function accountTotals(opts: { from?: string; to: string; types?: string[] }): Promise<AcctBal[]> {
  const res = await db.execute(sql`
    select a.id, a.code, a.name, a.name_bn, a.type, a.sys_key,
           coalesce(sum(l.debit), 0)::float as debit, coalesce(sum(l.credit), 0)::float as credit
    from accounts a
    left join journal_lines l on l.account_id = a.id
      and exists (select 1 from journal_entries e where e.id = l.entry_id
                  and e.doc_date <= ${opts.to} ${opts.from ? sql`and e.doc_date >= ${opts.from}` : sql``})
    ${opts.types ? sql`where a.type in (${sql.join(opts.types.map((t) => sql`${t}`), sql`, `)})` : sql``}
    group by a.id order by a.code`);
  return (res.rows as AcctBal[]).map((r) => ({ ...r, debit: Number(r.debit), credit: Number(r.credit) }));
}

export type LedgerLine = {
  line_id: number;
  doc_date: string;
  ref_type: string;
  ref_id: number;
  memo: string | null;
  debit: number;
  credit: number;
  party: string | null;
  others: string | null;
  sale_id: number | null;
  purchase_id: number | null;
  vkind: string | null;
};

/** একটা বা একাধিক খাতের লেনদেন (ক্যাশ বুক/লেজার) — সাথে একই এন্ট্রির অন্য খাতগুলোর নাম */
export async function ledgerLines(accountIds: number[], from: string, to: string): Promise<{ opening: number; lines: LedgerLine[] }> {
  if (!accountIds.length) return { opening: 0, lines: [] };
  const ids = sql.join(accountIds.map((i) => sql`${i}`), sql`, `);
  const [op, res] = await Promise.all([
    db.execute(sql`
      select coalesce(sum(l.debit - l.credit), 0)::float as v
      from journal_lines l join journal_entries e on e.id = l.entry_id
      where l.account_id in (${ids}) and e.doc_date < ${from}`),
    db.execute(sql`
      select l.id as line_id, e.doc_date::text, e.ref_type, e.ref_id, e.memo,
             l.debit::float, l.credit::float,
             coalesce(c.name, s.name) as party,
             (select string_agg(distinct coalesce(a2.name_bn, a2.name), ', ')
                from journal_lines l2 join accounts a2 on a2.id = l2.account_id
                where l2.entry_id = e.id and l2.account_id not in (${ids})
                  and coalesce(a2.sys_key, '') not in ('cogs', 'inventory')) as others,
             sr.sale_id, pr.purchase_id, v.kind as vkind
      from journal_lines l
      join journal_entries e on e.id = l.entry_id
      left join customers c on l.party_type = 'customer' and c.id = l.party_id
      left join suppliers s on l.party_type = 'supplier' and s.id = l.party_id
      left join sale_returns sr on e.ref_type = 'sale_return' and sr.id = e.ref_id
      left join purchase_returns pr on e.ref_type = 'purchase_return' and pr.id = e.ref_id
      left join vouchers v on e.ref_type = 'voucher' and v.id = e.ref_id
      where l.account_id in (${ids}) and e.doc_date between ${from} and ${to}
      order by e.doc_date, e.id, l.id
      limit 5000`),
  ]);
  return {
    opening: Number((op.rows[0] as { v: number }).v),
    lines: (res.rows as LedgerLine[]).map((r) => ({ ...r, debit: Number(r.debit), credit: Number(r.credit) })),
  };
}

/** কাস্টমার/সাপ্লায়ারের লেনদেন */
export async function partyLines(kind: "customer" | "supplier", partyId: number, from: string, to: string) {
  const [op, res] = await Promise.all([
    db.execute(sql`
      select coalesce(sum(l.debit - l.credit), 0)::float as v
      from journal_lines l join journal_entries e on e.id = l.entry_id
      where l.party_type = ${kind} and l.party_id = ${partyId} and e.doc_date < ${from}`),
    db.execute(sql`
      select e.id as entry_id, e.doc_date::text, e.ref_type, e.ref_id, e.memo,
             sum(l.debit)::float as debit, sum(l.credit)::float as credit,
             max(sr.sale_id) as sale_id, max(pr.purchase_id) as purchase_id, max(v.kind) as vkind
      from journal_lines l
      join journal_entries e on e.id = l.entry_id
      left join sale_returns sr on e.ref_type = 'sale_return' and sr.id = e.ref_id
      left join purchase_returns pr on e.ref_type = 'purchase_return' and pr.id = e.ref_id
      left join vouchers v on e.ref_type = 'voucher' and v.id = e.ref_id
      where l.party_type = ${kind} and l.party_id = ${partyId} and e.doc_date between ${from} and ${to}
      group by e.id
      order by e.doc_date, e.id`),
  ]);
  return {
    opening: Number((op.rows[0] as { v: number }).v),
    lines: (res.rows as (Omit<LedgerLine, "line_id" | "party" | "others"> & { entry_id: number })[]).map((r) => ({
      ...r,
      debit: Number(r.debit),
      credit: Number(r.credit),
    })),
  };
}

/** সব পার্টির বর্তমান ব্যালান্স (বাকি/দেনার তালিকা) */
export async function partyDues(kind: "customer" | "supplier", upto: string) {
  const t = kind === "customer" ? sql`customers` : sql`suppliers`;
  const res = await db.execute(sql`
    select p.id, p.name, p.phone, b.bal::float as balance, b.last_date::text
    from ${t} p
    join (select l.party_id, sum(l.debit - l.credit) as bal, max(e.doc_date) as last_date
          from journal_lines l join journal_entries e on e.id = l.entry_id
          where l.party_type = ${kind} and e.doc_date <= ${upto}
          group by l.party_id) b on b.party_id = p.id
    where round(b.bal, 2) <> 0
    order by ${kind === "customer" ? sql`b.bal desc` : sql`b.bal asc`}`);
  const sign = kind === "customer" ? 1 : -1;
  return (res.rows as { id: number; name: string; phone: string | null; balance: number; last_date: string }[]).map((r) => ({
    ...r,
    balance: sign * Number(r.balance),
  }));
}

/**
 * বাকি/দেনার বিবরণী: প্রতি পার্টির পূর্বের জের, এই সময়ে নতুন বাকি (দেনা), জমা (পরিশোধ), ব্যালান্স।
 * কাস্টমার: ধনাত্মক = কাস্টমারের কাছে পাওনা; সাপ্লায়ার: ধনাত্মক = সাপ্লায়ারকে দেনা।
 */
export async function partyStatement(kind: "customer" | "supplier", from: string, to: string) {
  const t = kind === "customer" ? sql`customers` : sql`suppliers`;
  const res = await db.execute(sql`
    select p.id, p.name, p.phone, p.address, b.opening::float as opening, b.dr::float as dr, b.cr::float as cr, b.last_date::text as last_date
    from ${t} p
    join (select l.party_id,
                 coalesce(sum(l.debit - l.credit) filter (where e.doc_date < ${from}), 0) as opening,
                 coalesce(sum(l.debit) filter (where e.doc_date >= ${from}), 0) as dr,
                 coalesce(sum(l.credit) filter (where e.doc_date >= ${from}), 0) as cr,
                 max(e.doc_date) as last_date
          from journal_lines l join journal_entries e on e.id = l.entry_id
          where l.party_type = ${kind} and l.party_id is not null and e.doc_date <= ${to}
          group by l.party_id) b on b.party_id = p.id
    where round(b.opening, 2) <> 0 or round(b.dr, 2) <> 0 or round(b.cr, 2) <> 0`);
  return (res.rows as { id: number; name: string; phone: string | null; address: string | null; opening: number; dr: number; cr: number; last_date: string }[]).map((r) => {
    const opening = Number(r.opening), dr = Number(r.dr), cr = Number(r.cr);
    // কাস্টমার: ডেবিট = নতুন বাকি, ক্রেডিট = জমা; সাপ্লায়ার: ক্রেডিট = নতুন দেনা, ডেবিট = পরিশোধ
    const prev = kind === "customer" ? opening : -opening;
    const added = kind === "customer" ? dr : cr;
    const paid = kind === "customer" ? cr : dr;
    return { id: Number(r.id), name: r.name, phone: r.phone, address: r.address?.trim() || null, prev, added, paid, balance: prev + added - paid, lastDate: r.last_date };
  });
}

export type LedgerRow = {
  line_id: number;
  doc_date: string;
  ref_type: string;
  ref_id: number;
  memo: string | null;
  debit: number;
  credit: number;
  pname: string | null;
  pphone: string | null;
  paddr: string | null;
  others: string | null;
  sale_id: number | null;
  purchase_id: number | null;
  vkind: string | null;
  legacy_no: string | null;
};

/**
 * এক খাতের লেজার; চাইলে একজন কাস্টমার/সাপ্লায়ারের লেনদেনেই সীমাবদ্ধ (পুরনো সিস্টেমের "User")।
 * প্রতিটা লাইনের সাথে সেই এন্ট্রির পার্টির নাম-ফোন-ঠিকানা ও বিপরীত খাতগুলো।
 */
export async function accountLedger(accountId: number, from: string, to: string, party?: { kind: "customer" | "supplier"; id: number }) {
  const pf = party
    ? sql`and exists (select 1 from journal_lines lp where lp.entry_id = e.id and lp.party_type = ${party.kind} and lp.party_id = ${party.id})`
    : sql``;
  const [op, res] = await Promise.all([
    db.execute(sql`
      select coalesce(sum(l.debit - l.credit), 0)::float as v
      from journal_lines l join journal_entries e on e.id = l.entry_id
      where l.account_id = ${accountId} and e.doc_date < ${from} ${pf}`),
    db.execute(sql`
      select l.id as line_id, e.doc_date::text, e.ref_type, e.ref_id, e.memo, l.debit::float, l.credit::float,
             p.name as pname, p.phone as pphone, p.address as paddr,
             (select string_agg(distinct coalesce(a2.name_bn, a2.name), ', ')
                from journal_lines l2 join accounts a2 on a2.id = l2.account_id
                where l2.entry_id = e.id and l2.account_id <> ${accountId}
                  and coalesce(a2.sys_key, '') not in ('cogs', 'inventory')) as others,
             sr.sale_id, pr.purchase_id, v.kind as vkind, s.legacy_no
      from journal_lines l
      join journal_entries e on e.id = l.entry_id
      left join lateral (
        select coalesce(c.name, su.name) as name, coalesce(c.phone, su.phone) as phone, coalesce(c.address, su.address) as address
        from journal_lines lq
        left join customers c on lq.party_type = 'customer' and c.id = lq.party_id
        left join suppliers su on lq.party_type = 'supplier' and su.id = lq.party_id
        where lq.entry_id = e.id and lq.party_id is not null
        limit 1) p on true
      left join sales s on e.ref_type = 'sale' and s.id = e.ref_id
      left join sale_returns sr on e.ref_type = 'sale_return' and sr.id = e.ref_id
      left join purchase_returns pr on e.ref_type = 'purchase_return' and pr.id = e.ref_id
      left join vouchers v on e.ref_type = 'voucher' and v.id = e.ref_id
      where l.account_id = ${accountId} and e.doc_date between ${from} and ${to} ${pf}
      order by e.doc_date, e.id, l.id
      limit 5000`),
  ]);
  return {
    opening: Number((op.rows[0] as { v: number }).v),
    lines: (res.rows as LedgerRow[]).map((r) => ({ ...r, debit: Number(r.debit), credit: Number(r.credit) })),
  };
}
