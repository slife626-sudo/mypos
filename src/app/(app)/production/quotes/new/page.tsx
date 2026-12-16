import { requirePerm } from "@/lib/auth";
import { todayDhaka } from "@/lib/docs";
import { productionReady } from "@/lib/production";
import { DEFAULT_LINES, NO_OPTS } from "@/lib/quote-calc";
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
  // কিছু না বললে সেভ করা প্রথম দরের তালিকা থেকে শুরু, যাতে দর বারবার লিখতে না হয়
  const key = from || (lists.sets[0] ? `set:${lists.sets[0].id}` : "");
  const s = key ? await loadQuoteStart(key) : null;
  return (
    <QuoteEditor
      lists={lists}
      can={{ work: user.perms.has("production.work"), receive: false }}
      startKey={s ? key : ""}
      init={{
        date: todayDhaka(), kind: "client", shape: s?.shape ?? "book", title: s?.title ?? "", spec: s?.spec ?? "", itemId: null, customerId: null, customerName: "", customerPhone: "", qty: s?.qty ? String(s.qty) : "1000",
        pages: s?.pages ? String(s.pages) : "", formaPages: String(s?.formaPages ?? 16), lines: s?.lines ?? DEFAULT_LINES.book, opts: { ...NO_OPTS, markup: s?.markup ?? "" }, note: "",
      }}
    />
  );
}
