import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse, todayDhaka } from "@/lib/docs";
import { fairDiscLabel, fairExpenses, fairLine, fairRows, getFair } from "@/lib/fairs";
import { payMethods } from "@/lib/pay-methods";
import { CloseForm } from "./CloseForm";

export const metadata = { title: "মেলা বন্ধ" };

const n = (x: number) => (Math.round(x * 1000) / 1000).toLocaleString("bn-BD");
const tk = (x: number) => `৳ ${Math.round(x).toLocaleString("bn-BD")}`;

export default async function ClosePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const f = await getFair(Number((await params).id));
  if (!f || !user.perms.has("transfers.manage") || !user.perms.has("sales.create") || !(await canUseWarehouse(user, f.warehouse_id))) notFound();
  if (f.status !== "open") redirect(`/fairs/${f.id}`);
  const [rows, exps, deps, methods] = await Promise.all([fairRows(f, user.id), fairExpenses(f.id), fairExpenses(f.id, "receive"), payMethods("bn")]);
  const retDone = Boolean(f.return_transfer_id), giftDone = Boolean(f.gift_adjust_id), dmgDone = Boolean(f.damage_adjust_id);
  const calc = rows
    .filter((r) => r.stock > 0.0005 || r.ret || r.gift || r.damage)
    .map((r) => {
      const ret = retDone ? 0 : r.ret, gift = giftDone ? 0 : r.gift, damage = dmgDone ? 0 : r.damage;
      const sold = r.stock - ret - gift - damage;
      const L = fairLine(r.price, Math.max(0, sold), r.pct);
      return { ...r, sold, value: L.net / 100, gross: L.gross / 100 };
    });
  const T = calc.reduce((a, r) => ({ stock: a.stock + r.stock, ret: a.ret + r.ret, gift: a.gift + r.gift, damage: a.damage + r.damage, giftCost: a.giftCost + (r.gift + r.damage) * r.cost, sold: a.sold + Math.max(0, r.sold), value: a.value + r.value, gross: a.gross + r.gross, cost: a.cost + Math.max(0, r.sold) * r.cost }), { stock: 0, ret: 0, gift: 0, damage: 0, giftCost: 0, sold: 0, value: 0, gross: 0, cost: 0 });
  const over = calc.filter((r) => r.sold < -0.0005);
  const blocked = over.length ? `${over.length}টা বই মেলায় যত ছিল তার চেয়ে বেশি গোনা হয়েছে (যেমন "${over[0].name}")। আগে গোনা ঠিক করুন।` : !T.ret && !T.gift && !T.damage && !retDone ? "এখনো কোনো বই গোনা হয়নি। সব বই বিক্রি হয়ে গেলে তবেই গোনা ছাড়া বন্ধ করুন।" : "";
  const expTotal = exps.reduce((s, e) => s + e.amount, 0);
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <Link href={`/fairs/${f.id}`} className="text-sm text-brand hover:underline">
          ← {f.name}
        </Link>
        <h1 className="text-xl font-bold">✅ মেলা বন্ধ: পর্যালোচনা</h1>
        <p className="text-sm text-gray-600">মিলিয়ে দেখুন, তারপর হাতে আসা টাকা লিখে বন্ধ করুন। বন্ধ করলে তিনটা কাজ একসাথে হবে: ফেরত বই "{f.home_name}"-এ ফিরবে, সৌজন্য কপি "প্রচার খরচ"-এ আর নষ্ট বই "স্টক সমন্বয়"-এ বাদ যাবে, আর বাকি সব কপি "বইমেলা: {f.name}" কাস্টমারের নামে এক বিলে বিক্রি হিসেবে লেখা হবে।</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {[
          ["মেলায় ছিল", `${n(T.stock)} কপি`],
          ["ফেরত গোনা", `${n(T.ret)} কপি`],
          ["সৌজন্য", `${n(T.gift)} কপি`],
          ["নষ্ট", `${n(T.damage)} কপি`],
          ["বিক্রি", `${n(T.sold)} কপি`],
          [`আসার কথা (${fairDiscLabel(f)})`, tk(T.value)],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-gray-200 bg-white px-3 py-2">
            <div className="text-sm text-gray-600">{l}</div>
            <div className="text-lg font-bold tabular-nums">{v}</div>
          </div>
        ))}
      </div>
      <p className="text-sm text-gray-700">
        আনুমানিক {T.value - T.cost - expTotal - T.giftCost >= 0 ? "লাভ" : "ক্ষতি"}: আসার কথা {tk(T.value)} − বিক্রিত বইয়ের কেনা দাম {tk(T.cost)} − খরচ {tk(expTotal)} − সৌজন্য ও নষ্ট কপির কেনা দাম {tk(T.giftCost)} = <b>{tk(Math.abs(T.value - T.cost - expTotal - T.giftCost))}</b>
      </p>
      <CloseForm fairId={f.id} today={todayDhaka()} start={f.start_date} expected={T.value} gross={T.gross} deposited={deps.reduce((s, e) => s + e.amount, 0)} expenses={exps.map((e) => ({ id: e.id, amount: e.amount, label: [e.head, e.note].filter(Boolean).join(" · ") || "খরচ", from: e.paid_from ?? "", date: e.doc_date }))} methods={methods.filter((m) => m.active).map((m) => ({ v: m.v, label: m.label }))} blocked={blocked} />
      <details className="card overflow-x-auto">
        <summary className="cursor-pointer font-semibold">প্রতিটা বইয়ের হিসাব ({n(calc.length)}টা বই)</summary>
        <table className="data-table mt-2">
          <thead>
            <tr>
              <th>বই</th>
              <th className="text-right">ছিল</th>
              <th className="text-right">ফেরত</th>
              <th className="text-right">সৌজন্য</th>
              <th className="text-right">নষ্ট</th>
              <th className="text-right">বিক্রি</th>
              <th className="text-right">ছাড়</th>
              <th className="text-right">টাকা</th>
            </tr>
          </thead>
          <tbody>
            {calc.map((r) => (
              <tr key={`${r.item_id}:${r.barcode}`} className={r.sold < -0.0005 ? "bg-red-50" : ""}>
                <td>{r.name}</td>
                <td className="text-right tabular-nums">{n(r.stock)}</td>
                <td className="text-right tabular-nums">{r.ret ? n(r.ret) : "—"}</td>
                <td className="text-right tabular-nums">{r.gift ? n(r.gift) : "—"}</td>
                <td className="text-right tabular-nums">{r.damage ? n(r.damage) : "—"}</td>
                <td className="text-right font-semibold tabular-nums">{n(r.sold)}</td>
                <td className="text-right tabular-nums">{n(r.pct)}%</td>
                <td className="text-right tabular-nums">{tk(r.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
