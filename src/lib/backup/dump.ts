import type { PoolClient } from "pg";

/**
 * পুরো ডাটাবেস → একটা SQL ফাইল (গঠন + ডাটা), নতুন ফাঁকা Postgres-এ চালালেই সব ফিরে আসে।
 * গঠনটা সরাসরি চলতি ডাটাবেস থেকে পড়া হয়, তাই sql/ ফোল্ডারের কোন ফাইল চালানো হয়েছে তা জানতে হয় না।
 * ক্রম: এক্সটেনশন → sequence → টেবিল → ডাটা → constraint/index → function/view → trigger (ডাটা ঢোকার সময় trigger যেন না চলে)।
 */
const BATCH = 400;
const NS = "'public'::regnamespace";
export const ident = (s: string) => `"${s.replace(/"/g, '""')}"`;
const lit = (v: string | null) => (v === null ? "NULL" : `'${v.replace(/'/g, "''")}'`);

export async function dumpSql(c: PoolClient, write: (s: string) => void): Promise<{ tables: number; rows: number }> {
  const q = async <T>(text: string) => (await c.query(text)).rows as T[];

  write(`-- ERP-র পুরো ব্যাকআপ। শুধু নতুন, ফাঁকা ডাটাবেসে চালাবেন।
-- চলতি ডাটাবেসে ভুলে চালালেও "already exists" বলে থেমে যাবে, কিছু বদলাবে না।
BEGIN;
SET LOCAL client_encoding = 'UTF8';
SET LOCAL standard_conforming_strings = on;
SET LOCAL check_function_bodies = off;
SET LOCAL timezone = 'UTC';
SET LOCAL datestyle = 'ISO, MDY';
SET LOCAL search_path = public;

`);
  for (const e of await q<{ n: string }>(`select extname as n from pg_extension where extname <> 'plpgsql' and extnamespace = ${NS}`)) write(`CREATE EXTENSION IF NOT EXISTS ${ident(e.n)} WITH SCHEMA public;\n`);

  for (const t of await q<{ n: string; l: string }>(
    `select quote_ident(t.typname) as n, string_agg(quote_literal(e.enumlabel), ', ' order by e.enumsortorder) as l from pg_type t join pg_enum e on e.enumtypid = t.oid where t.typnamespace = ${NS} group by t.typname`,
  ))
    write(`CREATE TYPE ${t.n} AS ENUM (${t.l});\n`);

  const seqs = await q<{ n: string; dt: string; st: string; mn: string; mx: string; inc: string; cy: boolean; ca: string; last: string | null; ident: boolean; own: string | null }>(`
    select quote_ident(s.sequencename) as n, s.data_type::text as dt, s.start_value as st, s.min_value as mn, s.max_value as mx, s.increment_by as inc, s.cycle = true as cy, s.cache_size as ca, s.last_value as last,
           coalesce(d.deptype = 'i', false) as ident,
           (select quote_ident(t.relname) || '.' || quote_ident(a.attname) from pg_class t join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid where t.oid = d.refobjid) as own
    from pg_sequences s join pg_class k on k.relname = s.sequencename and k.relnamespace = ${NS}
    left join pg_depend d on d.objid = k.oid and d.classid = 'pg_class'::regclass and d.refclassid = 'pg_class'::regclass and d.deptype in ('a', 'i')
    where s.schemaname = 'public' order by 1`);
  for (const s of seqs.filter((x) => !bool(x.ident)))
    write(`CREATE SEQUENCE ${s.n} AS ${s.dt} INCREMENT BY ${s.inc} MINVALUE ${s.mn} MAXVALUE ${s.mx} START WITH ${s.st} CACHE ${s.ca}${bool(s.cy) ? " CYCLE" : ""};\n`);
  write("\n");

  // ── টেবিল ──
  const cols = await q<{ t: string; c: string; ty: string; nn: boolean; def: string | null; gen: string; id: string; oid: string }>(`
    select k.relname as t, a.attname as c, format_type(a.atttypid, a.atttypmod) as ty, a.attnotnull as nn, pg_get_expr(d.adbin, d.adrelid) as def, a.attgenerated as gen, a.attidentity as id, k.oid::text as oid
    from pg_class k join pg_attribute a on a.attrelid = k.oid and a.attnum > 0 and not a.attisdropped
    left join pg_attrdef d on d.adrelid = k.oid and d.adnum = a.attnum
    where k.relnamespace = ${NS} and k.relkind = 'r' order by k.relname, a.attnum`);
  const tables = new Map<string, typeof cols>();
  for (const x of cols) tables.set(x.t, [...(tables.get(x.t) ?? []), x]);
  for (const [t, cs] of tables)
    write(
      `CREATE TABLE ${ident(t)} (\n${cs
        .map((x) => {
          const g = x.gen === "s" ? ` GENERATED ALWAYS AS (${x.def}) STORED` : x.gen === "v" ? ` GENERATED ALWAYS AS (${x.def})` : x.id ? ` GENERATED ${x.id === "a" ? "ALWAYS" : "BY DEFAULT"} AS IDENTITY` : x.def ? ` DEFAULT ${x.def}` : "";
          return `  ${ident(x.c)} ${x.ty}${g}${bool(x.nn) ? " NOT NULL" : ""}`;
        })
        .join(",\n")}\n);\n`,
    );
  for (const s of seqs) if (s.own && !bool(s.ident)) write(`ALTER SEQUENCE ${s.n} OWNED BY ${s.own};\n`);

  // ── ডাটা ── (cursor দিয়ে ভাগে ভাগে, যাতে বড় টেবিলেও মেমরি না ভরে)
  let rows = 0;
  const counts: [string, number][] = [];
  for (const [t, cs] of tables) {
    const real = cs.filter((x) => !x.gen);
    const list = real.map((x) => ident(x.c)).join(", ");
    let n = 0;
    await c.query(`declare bk no scroll cursor for select ${real.map((x) => `${ident(x.c)}::text`).join(", ")} from ${ident(t)}`);
    for (;;) {
      const r = await c.query({ text: `fetch ${BATCH} from bk`, rowMode: "array" });
      const part = r.rows as (string | null)[][];
      if (!part.length) break;
      if (!n) write(`\n-- ${t}\n`);
      write(`INSERT INTO ${ident(t)} (${list})${real.some((x) => x.id) ? " OVERRIDING SYSTEM VALUE" : ""} VALUES\n${part.map((v) => `(${v.map(lit).join(",")})`).join(",\n")};\n`);
      n += part.length;
    }
    await c.query("close bk");
    rows += n;
    counts.push([t, n]);
  }
  write("\n");
  for (const s of seqs) {
    const name = bool(s.ident) && s.own ? `pg_get_serial_sequence(${lit(s.own.split(".")[0])}, ${lit(s.own.split(".")[1].replace(/"/g, ""))})` : lit(s.n);
    if (s.last !== null) write(`SELECT pg_catalog.setval(${name}, ${s.last}, true);\n`);
  }

  // ── নিয়ম ও সূচি: আগে primary/unique/check, শেষে foreign key ──
  const con = await q<{ s: string }>(`
    select 'ALTER TABLE ' || quote_ident(k.relname) || ' ADD CONSTRAINT ' || quote_ident(o.conname) || ' ' || pg_get_constraintdef(o.oid) || ';' as s
    from pg_constraint o join pg_class k on k.oid = o.conrelid where k.relnamespace = ${NS} and k.relkind = 'r' and o.contype in ('p', 'u', 'x', 'f', 'c')
    order by array_position(array['p','u','x','c','f'], o.contype::text), k.relname, o.conname`);
  // index আর check-এ নিজের function থাকতে পারে, তাই function আগে
  const fns = await q<{ s: string }>(`
    select pg_get_functiondef(p.oid) as s from pg_proc p where p.pronamespace = ${NS} and p.prokind in ('f', 'p')
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.classid = 'pg_proc'::regclass and d.deptype = 'e') order by p.oid`);
  for (const f of fns) write(`\n${f.s.trimEnd()};\n`);
  write("\n");
  const fk = con.filter((x) => / FOREIGN KEY /.test(x.s));
  for (const x of con) if (!fk.includes(x)) write(`${x.s}\n`);
  for (const x of await q<{ s: string }>(`
    select pg_get_indexdef(i.indexrelid) || ';' as s from pg_index i join pg_class k on k.oid = i.indrelid
    where k.relnamespace = ${NS} and k.relkind = 'r' and not exists (select 1 from pg_constraint o where o.conindid = i.indexrelid and o.contype in ('p', 'u', 'x')) order by i.indexrelid::regclass::text`))
    write(`${x.s}\n`);
  for (const x of fk) write(`${x.s}\n`);
  for (const x of await q<{ s: string }>(`select 'CREATE VIEW ' || quote_ident(relname) || ' AS ' || pg_get_viewdef(oid) as s from pg_class where relnamespace = ${NS} and relkind = 'v'
      and not exists (select 1 from pg_depend d where d.objid = pg_class.oid and d.deptype = 'e') order by oid`))
    write(`${x.s}\n`);
  for (const x of await q<{ s: string }>(`select pg_get_triggerdef(g.oid) || ';' as s from pg_trigger g join pg_class k on k.oid = g.tgrelid where k.relnamespace = ${NS} and not g.tgisinternal order by k.relname, g.tgname`)) write(`${x.s}\n`);

  // ── শেষে নিজেই মিলিয়ে দেখে: একটা সারিও কম হলে পুরোটা বাতিল ──
  write(`
DO $check$
DECLARE r record; n bigint;
BEGIN
  FOR r IN SELECT * FROM (VALUES ${counts.map(([t, n]) => `(${lit(t)}, ${n}::bigint)`).join(", ")}) v(t, want) LOOP
    EXECUTE format('SELECT count(*) FROM %I', r.t) INTO n;
    IF n <> r.want THEN RAISE EXCEPTION 'মেলেনি: % টেবিলে % সারি, থাকার কথা %', r.t, n, r.want; END IF;
  END LOOP;
END $check$;
COMMIT;
SELECT 'সব ফিরেছে' AS result, ${tables.size} AS tables, ${rows} AS rows;
`);
  return { tables: tables.size, rows };
}

/** সব মান লেখা হিসেবে পড়ি, তাই boolean আসে 't' / 'f' */
const bool = (v: unknown) => v === true || v === "t";
