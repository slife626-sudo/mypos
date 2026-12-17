import { requirePerm } from "@/lib/auth";
import { todayDhaka } from "@/lib/docs";
import { productionReady } from "@/lib/production";
import { NO_OPTS, fitLines, newGeo, qn, startLines } from "@/lib/quote-calc";
import { NotReady } from "../../NotReady";
import { searchProdBooks } from "../../actions";
import { bookFacts, loadQuoteStart } from "../actions";
import { quoteLists } from "../load";
import { QuoteEditor } from "../QuoteEditor";

export const metadata = { title: "নতুন খরচের হিসাব" };

export default async function NewQuote({ searchParams }: { searchParams: Promise<{ from?: string; book?: string; qty?: string }> }) {
  const user = await requirePerm("production.quote");
  if (!(await productionReady())) return <NotReady />;
  const sp = await searchParams;
  const from = sp.from ?? "";
  const lists = await quoteLists();
  // দরের তালিকায় দর থাকলে সেখান থেকে; না থাকলে নাম দিয়ে রাখা প্রথম প্যাকেজ থেকে
  const listed = (lists.rates ?? []).some((r) => qn(r.rate) > 0);
  const key = from || (!listed && lists.sets[0] ? `set:${lists.sets[0].id}` : "");
  const s = key ? await loadQuoteStart(key) : null;
  const shape = s?.shape ?? "book", pages = s?.pages ?? 0, formaPages = s?.formaPages ?? 16;
  const geo = s && !key.startsWith("set:") ? (s.geo ?? null) : newGeo(shape === "book" ? "book" : "cal");
  // পুনর্মুদ্রণের পাতা থেকে: বই, কপি, দাম ও আগের প্লেট বসানো অবস্থায়
  const [book] = !s && Number(sp.book) > 0 ? await searchProdBooks("", Number(sp.book)) : [];
  if (book) {
    const x = await bookFacts(book.id);
    const n = qn(sp.qty), g = newGeo("book");
    const lines = startLines("book", lists.rates ?? []).map((l) => (l.step === "plate" && x.plates.includes(l.lane) ? { ...l, on: false } : l));
    return (
      <QuoteEditor
        lists={lists}
        can={{ work: user.perms.has("production.work"), receive: false }}
        startKey=""
        facts={x}
        init={{
          date: todayDhaka(), kind: "own", shape: "book", title: book.name, spec: "", itemId: book.id, customerId: null, customerName: "", customerPhone: "", qty: n > 0 ? String(Math.round(n)) : "1000",
          pages: book.pages ? String(book.pages) : "", formaPages: "16", lines: fitLines(lines, g, book.pages, 16), opts: { ...NO_OPTS, mrp: x.price ? String(x.price) : "", disc: x.disc ? String(x.disc) : "", geo: g }, note: "",
        }}
      />
    );
  }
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
