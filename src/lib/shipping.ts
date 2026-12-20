/**
 * বিক্রয়ের শিপিং / প্রাপক ও প্রেরকের তথ্য (ডেলিভারি চালান)।
 * হিসাব (বাকি, লেজার) কাস্টমারের নামেই থাকে — এগুলো শুধু ডেলিভারির জন্য।
 * ক্লায়েন্ট ও সার্ভার দুই জায়গাতেই ব্যবহার হয় (কোনো DB নেই)।
 */
export type ShipInfo = {
  /** ভিন্ন ঠিকানায় পাঠাতে হবে */
  on: boolean;
  /** কুরিয়ারে যাবে (কুরিয়ারের "বুক বাকি" তালিকায় আসবে) */
  courier: boolean;
  name: string;
  phone: string;
  address: string;
  date: string;
  note: string;
  fromName: string;
  fromPhone: string;
  fromAddress: string;
};

export const EMPTY_SHIP: ShipInfo = { on: false, courier: false, name: "", phone: "", address: "", date: "", note: "", fromName: "", fromPhone: "", fromAddress: "" };

type SaleShipCols = {
  shipName: string | null;
  shipPhone: string | null;
  shipAddress: string | null;
  shipDate: string | null;
  shipNote: string | null;
  fromName: string | null;
  fromPhone: string | null;
  fromAddress: string | null;
};

/** DB-র সারি → এডিটরের অবস্থা */
export function shipFromRow(s: Partial<SaleShipCols>, courier = false): ShipInfo {
  const name = s.shipName ?? "", phone = s.shipPhone ?? "", address = s.shipAddress ?? "";
  return {
    on: Boolean(name || phone || address),
    courier,
    name,
    phone,
    address,
    date: s.shipDate ?? "",
    note: s.shipNote ?? "",
    fromName: s.fromName ?? "",
    fromPhone: s.fromPhone ?? "",
    fromAddress: s.fromAddress ?? "",
  };
}

/** ড্রাফটের JSON / যেকোনো অজানা মান → নিরাপদ ShipInfo */
export function normShip(x: unknown): ShipInfo {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const s = (k: string, max: number) => String(o[k] ?? "").trim().slice(0, max);
  const date = s("date", 10);
  return {
    on: Boolean(o.on),
    courier: Boolean(o.courier),
    name: s("name", 200),
    phone: s("phone", 50),
    address: s("address", 1000),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
    note: s("note", 300),
    fromName: s("fromName", 200),
    fromPhone: s("fromPhone", 50),
    fromAddress: s("fromAddress", 1000),
  };
}

/** ফর্মের "ship" ফিল্ড → DB কলাম; টিক না থাকলে প্রাপকের ঘর খালি */
export function shipCols(x: unknown): SaleShipCols {
  const v = normShip(x);
  const on = v.on && Boolean(v.name || v.phone || v.address);
  const nz = (t: string) => t || null;
  return {
    shipName: on ? nz(v.name) : null,
    shipPhone: on ? nz(v.phone) : null,
    shipAddress: on ? nz(v.address) : null,
    shipDate: nz(v.date),
    shipNote: nz(v.note),
    fromName: nz(v.fromName),
    fromPhone: nz(v.fromPhone),
    fromAddress: nz(v.fromAddress),
  };
}

export function readShipForm(fd: FormData): SaleShipCols {
  try {
    return shipCols(JSON.parse(String(fd.get("ship") ?? "{}")));
  } catch {
    return shipCols({});
  }
}

export const hasShip = (s: { shipName?: string | null; shipPhone?: string | null; shipAddress?: string | null }) =>
  Boolean(s.shipName || s.shipPhone || s.shipAddress);

/** ফর্মের "ship" ফিল্ড থেকে "কুরিয়ারে যাবে" */
export const courierFromForm = (fd: FormData) => {
  try {
    return normShip(JSON.parse(String(fd.get("ship") ?? "{}"))).courier;
  } catch {
    return false;
  }
};
