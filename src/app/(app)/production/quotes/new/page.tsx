import { requirePerm } from "@/lib/auth";
import { todayDhaka } from "@/lib/docs";
import { productionReady } from "@/lib/production";
import { NO_OPTS, fitLines, newGeo, qn, startLines } from "@/lib/quote-calc";
import { NotReady } from "../../NotReady";
import { loadQuoteStart } from "../actions";
import { quoteLists } from "../load";
import { QuoteEditor } from "../QuoteEditor";

export const metadata = { title: "নতুন খরচের হিসাব" };

export default async function NewQuote({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const user = await requirePerm("production.quote");
  if (!(await productionReady())) return <NotReady />;
  const from = (await searchParams).from ?? "";
  const lists = await quoteLists();
  // দরের তালিকায় দর থাকলে সেখান থেকে; না থাকলে নাম দিয়ে রাখা প্রথম প্যাকেজ থেকে
  const listed = (lists.rates ?? []).some((r) => qn(r.rate) > 0);
  const key = from || (!listed && lists.sets[0] ? `set:${lists.sets[0].id}` : "");
  const s = key ? await loadQuoteStart(key) : null;
  const shape = s?.shape ?? "book", pages = s?.pages ?? 0, formaPages = s?.formaPages ?? 16;
  const geo = s && !key.startsWith("set:") ? (s.geo ?? null) : newGeo(shape === "book" ? "book" : "cal");
  return (
    <QuoteEditor
      lists={lists}
      can={{ work: user.perms.has("production.work"), receive: false }}
      startKey={s ? key : ""}
      init={{
        date: todayDhaka(), kind: "client", shape, title: s?.title ?? "", spec: s?.spec ?? "", itemId: null, customerId: null, customerName: "", customerPhone: "", qty: s?.qty ? String(s.qty) : "1000",
        pages: pages ? String(pages) : "", formaPages: String(formaPages), lines: fitLines(s?.lines ?? startLines("book", lists.rates ?? []), geo, pages, formaPages), opts: { ...NO_OPTS, markup: s?.markup ?? "", geo }, note: "",
      }}
    />
  );
}
