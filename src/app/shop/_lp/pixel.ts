"use client";

/**
 * Facebook (Meta) Pixel — শুধু ল্যান্ডিং পেইজে চালু হয়।
 * ল্যান্ডিং পেইজ থেকে চেকআউটে গেলে সেখানকার অর্ডারও গোনা হয়; Pixel চালু না থাকলে সব ফাংশন চুপচাপ কিছু করে না।
 * কাস্টমারের নাম, মোবাইল বা ঠিকানা Facebook-এ পাঠানো হয় না।
 */
type Fbq = ((...a: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[][]; push: Fbq; loaded: boolean; version: string; disablePushState?: boolean };
type W = Window & { fbq?: Fbq; _fbq?: Fbq };

let pixel = "";
const inited = new Set<string>();

/** Pixel চালু করে PageView পাঠায় */
export function startPixel(id: string) {
  if (!/^\d{8,20}$/.test(id)) {
    pixel = "";
    return;
  }
  const w = window as W;
  if (!w.fbq) {
    const q: Fbq = Object.assign(
      (...a: unknown[]) => {
        if (q.callMethod) q.callMethod(...a);
        else q.queue.push(a);
      },
      { queue: [] as unknown[][], loaded: true, version: "2.0" },
    ) as Fbq;
    q.push = q;
    // পাতা বদলালে নিজে থেকে বাড়তি PageView নয় — আমরা নিজেরা পাঠাই
    q.disablePushState = true;
    w.fbq = q;
    w._fbq ??= q;
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
  }
  if (!inited.has(id)) {
    inited.add(id);
    w.fbq("init", id);
  }
  pixel = id;
  track("PageView");
}

/** trackSingle: একাধিক পেইজে আলাদা Pixel থাকলেও শুধু এই পেইজেরটাতে যায় */
export function track(event: string, data: Record<string, unknown> = {}, eventID?: string) {
  if (!pixel) return;
  (window as W).fbq?.("trackSingle", pixel, event, data, ...(eventID ? [{ eventID }] : []));
}

/** বইয়ের তালিকা → Facebook-এর চেনা গঠন (value টাকায়) */
export const goods = (l: { id: number; qty: number; price: number }[]) => ({
  content_type: "product",
  content_ids: l.map((x) => String(x.id)),
  contents: l.map((x) => ({ id: String(x.id), quantity: x.qty, item_price: x.price })),
  num_items: l.reduce((a, x) => a + x.qty, 0),
  value: l.reduce((a, x) => a + x.price * x.qty, 0),
  currency: "BDT",
});

/** অর্ডার সম্পন্ন — value বইয়ের দাম, ডেলিভারি চার্জ ছাড়া */
export const trackOrder = (orderId: number, l: { id: number; qty: number; price: number }[], subtotal: number) =>
  track("Purchase", { ...goods(l), value: subtotal }, `order-${orderId}`);
