import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { productionQuotes } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { allowedWarehouses, fmtDate, partyOptions, todayDhaka } from "@/lib/docs";
import { payMethods } from "@/lib/pay-methods";
import { loadOrder, loadProduction, productionReady } from "@/lib/production";
import { formas, isFlat, num, poNo } from "@/lib/production-calc";
import { orderPapers, pressReady, quotesFor, taskFor } from "@/lib/press";
import { cardRows, cardText } from "@/lib/job-card";
import { rateItems } from "@/lib/rate-items";
import { cleanLines } from "@/lib/quote-calc";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { Flash } from "@/components/Flash";
import { NotReady } from "../NotReady";
import { PaperPlanForm } from "../PaperPlanForm";
import { Board } from "./Board";
import { DueBox } from "./DueBox";

export const metadata = { title: "প্রোডাকশন অর্ডার" };

const OK: Record<string, string> = { new: "অর্ডার তৈরি হয়েছে। এখন প্লেট বা ছাপার ধাপে চাপ দিয়ে কাজ লিখুন।", saved: "সেভ হয়েছে" };

export default async function ProductionOrder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("production.view");
  if (!(await productionReady())) return <NotReady />;
  const id = Number((await params).id);
  const p = Number.isInteger(id) && id > 0 && id < 2e9 ? await loadOrder(id) : null;
  if (!p) notFound();
  const { order: o, calc: _calc, ...data } = p;
  const [others, sup, methods, whs] = await Promise.all([
    o.customerId ? Promise.resolve([]) : loadProduction(sql`o.customer_id is null and o.item_id = ${o.itemId} and o.id <> ${id} and o.status <> 'cancelled'`, sql`o.id desc`, 30),
    partyOptions("supplier"),
    payMethods("bn"),
    allowedWarehouses(user, { noFair: true }),
  ]);
  const ok = (await searchParams).ok ?? "";
  const fresh = !p.jobs.length && !p.costs.length;
  const can = { work: user.perms.has("production.work"), send: user.perms.has("production.send"), del: user.perms.has("production.delete"), addSupplier: user.perms.has("suppliers.edit"), bill: user.perms.has("sales.create"), receive: user.perms.has("vouchers.create") };
  const [q] = o.quoteId ? await db.select().from(productionQuotes).where(eq(productionQuotes.id, o.quoteId)) : [];
  const fm = formas(o.pages, o.formaPages);
  const [ready6, qi] = await Promise.all([pressReady(), quotesFor([o.quoteId])]);
  const info = qi.get(o.quoteId ?? 0);
  const papers = orderPapers(p, info);
  const rates = ready6 && can.work && taskFor(p).press > 0 && (!papers || o.papers) ? ((await rateItems()) ?? []).filter((r) => r.step === "paper") : [];
  // প্রতি কপিতে কত শিট: কোটেশন বা হাতে লেখা কাগজ থেকে; জানা না থাকলে ০, তখন কোনো আন্দাজ দেখানো হয় না
  const per = (lane: string, n: number) => (n > 0 ? ((papers ?? []).filter((u) => u.lane === lane).reduce((a, u) => a + u.reams, 0) * 500) / n : 0);
  const card = cardText(p, cardRows(p, info, papers));
  const meta = [poNo(id), o.customer ? `ক্লায়েন্ট: ${o.customer}${o.customerPhone ? ` (${o.customerPhone})` : ""}` : null, o.edition, fmtDate(o.date, "bn"), fm ? `${num(o.pages)} পৃষ্ঠা, ${num(fm)} ফর্মা` : null, isFlat(p.steps) ? `পরিমাণ ${num(o.innerQty)}` : `পরিকল্পনা: ভিতর ${num(o.innerQty)}, কভার ${num(o.coverQty)}`, o.by].filter(Boolean).join(" · ");

  return (
    <div className="space-y-4">
      <Flash ok={ok === "new" && !fresh ? undefined : OK[ok]} />
      <div className="flex flex-wrap items-start gap-3">
        {o.image && <img src={o.image} alt="" className="h-16 w-12 rounded object-cover shadow-sm" />}
        <div className="mr-auto min-w-0">
          <h1 className="text-xl leading-tight font-bold">{o.title}</h1>
          <p className="mt-1 text-sm text-gray-600">{meta}</p>
          {o.note && <p className="mt-1 text-sm whitespace-pre-line text-gray-700">{o.note}</p>}
        </div>
        <Link href="/production" className="btn-outline">সব অর্ডার</Link>
        <WhatsAppButton text={card} phones={[]} lang="bn" title="জব কার্ড পাঠান" buttonLabel="জব কার্ড পাঠান" images={[{ label: "জব কার্ড", url: `/print/job/${id}` }]} fileName={poNo(id)} />
        <Link href={`/print/job/${id}`} target="_blank" className="btn-outline">জব কার্ড প্রিন্ট</Link>
        {can.work && o.status === "running" && <Link href={`/production/${id}/edit`} className="btn-outline">অর্ডার এডিট</Link>}
      </div>
      {ready6 && o.status === "running" && (can.work ? <DueBox id={id} due={o.due} rush={o.rush} /> : o.due && <p className="text-sm">দিতে হবে {fmtDate(o.due, "bn")}{o.rush && " · জরুরি"}</p>)}
      {rates.length > 0 && o.status === "running" && (
        <details className="card p-0" open={!papers}>
          <summary className="cursor-pointer px-4 py-3 font-medium">{papers ? "এই কাজের কাগজ" : "এই কাজে কোন কাগজ কত লাগবে, লিখে রাখুন"}</summary>
          <div className="px-4 pb-4"><PaperPlanForm orderId={id} lanes={[o.innerQty > 0 && "inner", o.coverQty > 0 && "cover"].filter(Boolean) as ("inner" | "cover")[]} papers={rates.map((r) => ({ id: r.id, name: r.name, sheet: r.sheet }))} init={o.papers ?? []} /></div>
        </details>
      )}
      <Board
        key={o.version}
        order={{ id, version: o.version, status: o.status, formas: fm, per: { inner: per("inner", o.innerQty), cover: per("cover", o.coverQty) }, innerQty: o.innerQty, coverQty: o.coverQty, client: o.customerId ? { id: o.customerId, name: o.customer ?? "", phone: o.customerPhone } : null }}
        quote={q ? { id: q.id, qty: q.qty, price: Number(q.priceTotal), own: q.kind === "own", formas: formas(q.pages, q.formaPages), lines: cleanLines(q.lines).lines } : null}
        data={data}
        can={can}
        today={todayDhaka()}
        suppliers={sup.map((s) => ({ id: s.id, name: s.phone ? `${s.name} (${s.phone})` : s.name }))}
        methods={methods.filter((m) => m.active).map((m) => ({ v: m.v, label: m.label }))}
        allMethods={methods.map((m) => ({ v: m.v, label: m.label }))}
        warehouses={whs}
        others={others
          .map((x) => ({ id: x.order.id, version: x.order.version, edition: x.order.edition, inner: x.calc.innerEnd ? { wait: x.calc.innerEnd.wait, unit: x.calc.innerEnd.unit } : null, cover: x.calc.coverEnd ? { wait: x.calc.coverEnd.wait, unit: x.calc.coverEnd.unit } : null }))
          .filter((x) => (x.inner?.wait ?? 0) > 0 || (x.cover?.wait ?? 0) > 0)}
      />
    </div>
  );
}
