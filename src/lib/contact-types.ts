/** কাস্টমার/সাপ্লায়ার ফর্মের ডেটা (ক্লায়েন্ট ও সার্ভার দুই জায়গায় ব্যবহার) */
export type ContactInput = {
  customerId: number | null;
  supplierId: number | null;
  name: string;
  phone: string;
  email: string;
  address: string;
  isCustomer: boolean;
  isSupplier: boolean;
  priceTier: string;
  // পূর্ণ ফর্মে
  code?: string;
  custOpening?: string;
  creditLimit?: string;
  suppOpening?: string;
  active?: boolean;
};

export type ContactResult =
  | { ok: true; customerId: number | null; supplierId: number | null; name: string; phone: string | null; priceTier: string | null; existed: boolean }
  | { ok: false; error: string };

export const emptyContact = (o: Partial<ContactInput> = {}): ContactInput => ({
  customerId: null,
  supplierId: null,
  name: "",
  phone: "",
  email: "",
  address: "",
  isCustomer: true,
  isSupplier: false,
  priceTier: "",
  code: "",
  custOpening: "0",
  creditLimit: "0",
  suppOpening: "0",
  active: true,
  ...o,
});
