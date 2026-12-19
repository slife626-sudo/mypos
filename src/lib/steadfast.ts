/**
 * Steadfast Courier API (portal.packzy.com)।
 * চাবি থাকে Vercel-এর Environment Variables-এ: STEADFAST_API_KEY, STEADFAST_SECRET_KEY।
 * ভুল চাবিতে ১০ বার চেষ্টা করলে Steadfast এক ঘণ্টা আটকে দেয়, তাই কোনো অনুরোধ নিজে থেকে আবার পাঠানো হয় না।
 */
const BASE = () => (process.env.STEADFAST_BASE_URL || "https://portal.packzy.com/api/v1").replace(/\/+$/, "");
export const sfReady = () => Boolean(process.env.STEADFAST_API_KEY && process.env.STEADFAST_SECRET_KEY);

export type SfOrder = { invoice: string; recipient_name: string; recipient_phone: string; recipient_address: string; cod_amount: number; note?: string; item_description?: string };
type Res = { ok: boolean; http: number; body: Record<string, unknown> | null; error?: string };

const ERR: Record<number, string> = {
  401: "Steadfast চাবি মেলেনি। Vercel-এ STEADFAST_API_KEY আর STEADFAST_SECRET_KEY ঠিক আছে কি না দেখুন। বারবার চেষ্টা করবেন না, ১০ বার ভুল হলে Steadfast এক ঘণ্টা আটকে দেয়।",
  403: "Steadfast অ্যাকাউন্ট এখন অনুমতি দিচ্ছে না (অ্যাকাউন্ট বন্ধ বা KYC বাকি)। Steadfast-এর ড্যাশবোর্ড দেখুন।",
  429: "Steadfast-এ খুব বেশি অনুরোধ গেছে। কিছুক্ষণ পরে চেষ্টা করুন।",
};

async function call(method: "GET" | "POST", path: string, body?: unknown, timeout = 25_000): Promise<Res> {
  if (!sfReady()) return { ok: false, http: 0, body: null, error: "Steadfast-এর চাবি বসানো হয়নি" };
  try {
    const r = await fetch(BASE() + path, {
      method,
      headers: { "Api-Key": process.env.STEADFAST_API_KEY!, "Secret-Key": process.env.STEADFAST_SECRET_KEY!, "Content-Type": "application/json", Accept: "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    const inner = j && typeof j.status === "number" ? j.status : r.status;
    if (r.ok && inner === 200) return { ok: true, http: 200, body: j };
    return { ok: false, http: inner, body: j, error: ERR[inner] ?? message(j) ?? `Steadfast সাড়া দিয়েছে ${inner}` };
  } catch (e) {
    return { ok: false, http: -1, body: null, error: (e as Error).name === "TimeoutError" ? "Steadfast সময়মতো সাড়া দেয়নি" : "Steadfast-এ যোগাযোগ করা যায়নি" };
  }
}

/** Steadfast-এর ভুলের লেখা যেকোনো আকারে এলে এক লাইনে */
export function message(j: unknown): string | undefined {
  if (!j || typeof j !== "object") return typeof j === "string" ? j : undefined;
  const o = j as Record<string, unknown>;
  const e = o.errors ?? o.error;
  if (e && typeof e === "object") return Object.values(e as Record<string, unknown>).flat().map(String).join(" ");
  if (typeof e === "string") {
    try {
      const p = JSON.parse(e) as unknown;
      if (Array.isArray(p)) return p.map(String).join(", ");
    } catch {}
    return e;
  }
  return typeof o.message === "string" ? o.message : undefined;
}

export type Booked = { invoice: string; ok: true; consignment_id: number; tracking_code: string; status: string } | { invoice: string; ok: false; error: string; unsure?: boolean };

/** একটা হলে create_order, বেশি হলে bulk-order (একবারে ৫০০ পর্যন্ত) */
export async function book(orders: SfOrder[]): Promise<Booked[]> {
  if (orders.length === 1) {
    const r = await call("POST", "/create_order", orders[0]);
    const c = (r.body?.consignment ?? null) as Record<string, unknown> | null;
    if (r.ok && c?.consignment_id) return [{ invoice: orders[0].invoice, ok: true, consignment_id: Number(c.consignment_id), tracking_code: String(c.tracking_code ?? ""), status: String(c.status ?? "in_review") }];
    // যোগাযোগ কেটে গেলে বা ৫০০: হয়তো বুক হয়ে গেছে, পরে নম্বর দিয়ে খুঁজতে হবে
    return [{ invoice: orders[0].invoice, ok: false, error: r.error ?? "বুক হয়নি", unsure: r.http < 0 || r.http >= 500 }];
  }
  const r = await call("POST", "/create_order/bulk-order", orders, 60_000);
  const list = (Array.isArray(r.body?.data) ? r.body!.data : []) as Record<string, unknown>[];
  return orders.map((o) => {
    const x = list.find((y) => String(y.invoice) === o.invoice);
    if (x && x.status === "success" && x.consignment_id) return { invoice: o.invoice, ok: true, consignment_id: Number(x.consignment_id), tracking_code: String(x.tracking_code ?? ""), status: "in_review" };
    if (x) return { invoice: o.invoice, ok: false, error: message({ error: x.error }) ?? "বুক হয়নি" };
    return { invoice: o.invoice, ok: false, error: r.error ?? "Steadfast এই পার্সেলের কোনো উত্তর দেয়নি", unsure: !r.ok && (r.http < 0 || r.http >= 500) };
  });
}

export async function statusOf(by: { cid?: number | null; invoice?: string }): Promise<{ status?: string; error?: string; http: number }> {
  const r = by.cid ? await call("GET", `/status_by_cid/${by.cid}`) : await call("GET", `/status_by_invoice/${encodeURIComponent(by.invoice ?? "")}`);
  const s = r.body?.delivery_status;
  return r.ok && typeof s === "string" ? { status: s, http: 200 } : { error: r.error ?? "অবস্থা পাওয়া যায়নি", http: r.http };
}

export async function balance(): Promise<{ amount?: number; error?: string }> {
  const r = await call("GET", "/get_balance", undefined, 10_000);
  return r.ok ? { amount: Number(r.body?.current_balance ?? 0) } : { error: r.error };
}
