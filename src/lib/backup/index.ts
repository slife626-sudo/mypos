import { Pool } from "pg";
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from "fflate";
import { dumpSql } from "./dump";
import { bookSheets } from "./sheets";
import { xlsx } from "./xlsx";

const README = (at: string, rows: number) => `ERP ব্যাকআপ
নেওয়ার সময়: ${at}
মোট তথ্য: ${rows} সারি

এই ফাইলে আপনার সব হিসাব ও কাস্টমারের তথ্য আছে। কারও সাথে শেয়ার করবেন না।

১) hisab.xlsx
   খুলে পড়া, খোঁজা ও প্রিন্ট করার জন্য। সিস্টেম বন্ধ থাকলে এটা দেখে কাজ চালানো যায়।

২) puro-data.sql
   পুরো ডাটাবেস। খুলে কিছু বদলাবেন না। ডাটাবেস নষ্ট হলে এটা দিয়ে সব ফেরানো হয়:
   ক) Neon-এ একটা নতুন, ফাঁকা প্রজেক্ট খুলুন।
   খ) যে কম্পিউটারে PostgreSQL আছে সেখানে চালান:
      psql "নতুন প্রজেক্টের connection string" -v ON_ERROR_STOP=1 -f puro-data.sql
      শেষে "সব ফিরেছে" লেখা আসবে। মাঝে কোনো ভুল হলে কিছুই ঢুকবে না, আবার চালানো যাবে।
   গ) Vercel-এর Environment Variables-এ DATABASE_URL বদলে নতুনটা দিয়ে Redeploy করুন।
   চলতি ডাটাবেসে ভুলে চালালেও কিছু বদলাবে না, "already exists" বলে থেমে যাবে।

মনে রাখবেন
- ফেরালে ব্যাকআপ নেওয়ার সময়ের অবস্থায় ফিরবে। এর পরের লেনদেন থাকবে না।
- বইয়ের ছবি ও PDF এখানে নেই, শুধু সেগুলোর লিংক আছে।
`;

/** একটাই মুহূর্তের ছবি (repeatable read): নেওয়ার মাঝে কেউ বিক্রি করলেও হিসাব অর্ধেক ঢোকে না */
export async function makeBackup(): Promise<{ name: string; chunks: Uint8Array[]; bytes: number }> {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 15_000 });
  const c = await pool.connect();
  const chunks: Uint8Array[] = [];
  try {
    await c.query("begin isolation level repeatable read read only");
    await c.query("set local timezone = 'UTC'; set local datestyle = 'ISO, MDY'; set local intervalstyle = 'postgres'; set local extra_float_digits = 3; set local bytea_output = 'hex'; set local search_path = public; set local statement_timeout = '240s'");
    // সব মান ডাটাবেসের লেখা হুবহু (তারিখ/দশমিক JavaScript-এ বদলে যেন না যায়)
    const run = c.query.bind(c) as (q: unknown) => Promise<unknown>;
    (c as { query: unknown }).query = (q: string | object) => run({ ...(typeof q === "string" ? { text: q } : q), types: { getTypeParser: () => (v: string) => v } });

    const zip = new Zip((err, d) => {
      if (err) throw err;
      chunks.push(d);
    });
    const now = new Date();
    const add = (name: string, data: Uint8Array, packed = false) => {
      const f = packed ? new ZipPassThrough(name) : new ZipDeflate(name, { level: 6 });
      f.mtime = now;
      zip.add(f);
      f.push(data, true);
    };
    const f = new ZipDeflate("puro-data.sql", { level: 6 });
    f.mtime = now;
    zip.add(f);
    let buf: string[] = [];
    let len = 0;
    const flush = (end = false) => {
      f.push(strToU8(buf.join("")), end);
      buf = [];
      len = 0;
    };
    const { rows } = await dumpSql(c, (s) => {
      buf.push(s);
      if ((len += s.length) > 500_000) flush();
    });
    flush(true);
    add("hisab.xlsx", xlsx(await bookSheets(c)), true);
    const at = new Intl.DateTimeFormat("bn-BD", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(now);
    add("poro-agey.txt", strToU8("\ufeff" + README(at, rows).replace(/\n/g, "\r\n")));
    zip.end();
    await run("commit");
    const d = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(now).replace(" ", "-").replace(":", "");
    return { name: `erp-backup-${d}.zip`, chunks, bytes: chunks.reduce((a, x) => a + x.length, 0) };
  } finally {
    c.release(true);
    await pool.end().catch(() => {});
  }
}

/** পুরোটা বানানো শেষ হলে তবেই পাঠাই, তাই মাঝপথে ভুল হলে অর্ধেক ফাইল নামে না। ভাগে ভাগে পাঠাই, কারণ Vercel একবারে ৪.৫ MB-র বেশি দেয় না */
export async function backupResponse(): Promise<{ res: Response; bytes: number }> {
  const b = await makeBackup();
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(ctl) {
      if (i < b.chunks.length) ctl.enqueue(b.chunks[i++]);
      else ctl.close();
    },
  });
  return {
    bytes: b.bytes,
    res: new Response(body, { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${b.name}"`, "x-backup-bytes": String(b.bytes), "x-backup-name": b.name, "cache-control": "no-store" } }),
  };
}
