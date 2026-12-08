import type { L } from "./i18n-core";
import type { VoucherKind } from "./accounting";

/**
 * Accounting মেনুর প্রতিটা ভাউচার-অংশ আলাদা পেইজ: তালিকা + নতুন যোগ।
 * একটা অংশে একাধিক ধরন থাকতে পারে (যেমন ঋণ: গ্রহণ/পরিশোধ/প্রদান/আদায়)।
 */
export type SectionKey = "receive" | "payment" | "expense" | "income" | "transfer" | "loan" | "refund" | "writeoff" | "commission" | "cdiscount";

export type Section = {
  key: SectionKey;
  path: string;
  kinds: VoucherKind[];
  title: L;
  sub: L;
  newLabel: L;
  color: string;
  /** তালিকায় কোন কলামে ভাগ করে মোট দেখাবে */
  groupBy: "account" | "counter" | "kind" | "party";
};

export const SECTIONS: Section[] = [
  {
    key: "receive",
    path: "/receives",
    kinds: ["receive"],
    title: { en: "Receives (collections)", bn: "আদায় (Receive)" },
    sub: { en: "Money collected from customers", bn: "কাস্টমারের কাছ থেকে টাকা আদায়ের হিসাব" },
    newLabel: { en: "Add receive", bn: "নতুন আদায়" },
    color: "#16a34a",
    groupBy: "account",
  },
  {
    key: "payment",
    path: "/payments",
    kinds: ["payment"],
    title: { en: "Payments (to suppliers)", bn: "পরিশোধ (Payment)" },
    sub: { en: "Money paid to suppliers", bn: "সাপ্লায়ারকে টাকা পরিশোধের হিসাব" },
    newLabel: { en: "Add payment", bn: "নতুন পরিশোধ" },
    color: "#dc2626",
    groupBy: "account",
  },
  {
    key: "expense",
    path: "/expenses",
    kinds: ["expense"],
    title: { en: "Expenses", bn: "খরচ (Expense)" },
    sub: { en: "Rent, salary, transport and other costs", bn: "ভাড়া, বেতন, পরিবহন সহ সব খরচ" },
    newLabel: { en: "Add expense", bn: "নতুন খরচ" },
    color: "#ea580c",
    groupBy: "counter",
  },
  {
    key: "income",
    path: "/incomes",
    kinds: ["income"],
    title: { en: "Other incomes", bn: "অন্যান্য আয় (Income)" },
    sub: { en: "Income other than sales", bn: "বিক্রয় ছাড়া অন্যান্য আয়" },
    newLabel: { en: "Add income", bn: "নতুন আয়" },
    color: "#0d9488",
    groupBy: "counter",
  },
  {
    key: "cdiscount",
    path: "/collection-discounts",
    kinds: ["collect_discount"],
    title: { en: "Collection discounts", bn: "আদায়ে ছাড় (কাস্টমার)" },
    sub: { en: "Discount given to customers while collecting dues", bn: "বাকি আদায়ের সময় কাস্টমারকে দেওয়া ছাড় — বাকি কমে, বিক্রয় ছাড় খাতে যায়" },
    newLabel: { en: "Add discount", bn: "নতুন ছাড়" },
    color: "#be185d",
    groupBy: "party",
  },
  {
    key: "commission",
    path: "/supplier-commissions",
    kinds: ["commission"],
    title: { en: "Supplier commissions", bn: "সাপ্লায়ার কমিশন / ছাড়" },
    sub: { en: "Commission / discount received from suppliers — reduces payable", bn: "সাপ্লায়ারের দেওয়া কমিশন বা ছাড় — দেনা কমে, আয় হিসেবে ওঠে" },
    newLabel: { en: "Add commission", bn: "নতুন কমিশন" },
    color: "#0f766e",
    groupBy: "party",
  },
  {
    key: "transfer",
    path: "/cash-transfers",
    kinds: ["transfer"],
    title: { en: "Bank / cash transfers", bn: "ক্যাশ / ব্যাংক ট্রান্সফার" },
    sub: { en: "Moving money between cash, bank and mobile accounts", bn: "ক্যাশ, ব্যাংক ও মোবাইল ব্যাংকিংয়ের মধ্যে টাকা স্থানান্তর" },
    newLabel: { en: "Add transfer", bn: "নতুন ট্রান্সফার" },
    color: "#4f46e5",
    groupBy: "account",
  },
  {
    key: "loan",
    path: "/loans",
    kinds: ["loan_take", "loan_repay", "loan_give", "loan_collect"],
    title: { en: "Loans", bn: "ঋণ (Loan)" },
    sub: { en: "Loans taken / given and their repayments", bn: "ঋণ গ্রহণ, পরিশোধ, প্রদান ও আদায়" },
    newLabel: { en: "Add loan entry", bn: "নতুন ঋণ এন্ট্রি" },
    color: "#b45309",
    groupBy: "kind",
  },
  {
    key: "refund",
    path: "/refunds",
    kinds: ["refund_customer", "refund_supplier"],
    title: { en: "Refunds", bn: "রিফান্ড (টাকা ফেরত)" },
    sub: { en: "Money returned to customers / from suppliers", bn: "কাস্টমারকে টাকা ফেরত ও সাপ্লায়ার থেকে টাকা ফেরত" },
    newLabel: { en: "Add refund", bn: "নতুন রিফান্ড" },
    color: "#0891b2",
    groupBy: "kind",
  },
  {
    key: "writeoff",
    path: "/writeoffs",
    kinds: ["writeoff"],
    title: { en: "Write-offs (bad debt)", bn: "রাইট-অফ (অনাদায়ী বাকি)" },
    sub: { en: "Customer dues written off as uncollectable", bn: "আদায় অযোগ্য কাস্টমার-বাকি মওকুফ" },
    newLabel: { en: "Add write-off", bn: "নতুন রাইট-অফ" },
    color: "#6b7280",
    groupBy: "kind",
  },
];

export const sectionByKey = (k: string) => SECTIONS.find((s) => s.key === k);
export const sectionOfKind = (k: string) => SECTIONS.find((s) => (s.kinds as string[]).includes(k)) ?? SECTIONS[0];
