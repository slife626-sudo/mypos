import type { PgTableWithColumns } from "drizzle-orm/pg-core";
import * as s from "@/db/schema";
import type { L } from "./i18n-core";

/**
 * সাধারণ মাস্টার-ডেটা রিসোর্সের সংজ্ঞা।
 * নতুন একটা সহজ টেবিল যোগ করতে চাইলে এখানে একটা এন্ট্রি দিলেই
 * লিস্ট, সার্চ, যোগ/এডিট/ডিলিট পেইজ আর পারমিশন নিজে থেকেই তৈরি হয়।
 */

export type FieldType = "text" | "textarea" | "email" | "int" | "money" | "checkbox" | "select" | "enum" | "lang" | "image";

export type Field = {
  name: string;
  label: L;
  type: FieldType;
  required?: boolean;
  /** select হলে কোন রিসোর্স থেকে অপশন আসবে (name কলাম দেখানো হয়) */
  ref?: ResourceKey;
  /** লিস্ট টেবিলে কলাম হিসেবে দেখাবে কিনা */
  list?: boolean;
  /** enum হলে নির্দিষ্ট অপশন */
  options?: { value: string; label: L }[];
  maxLength?: number;
};

export type Resource = {
  key: ResourceKey;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: PgTableWithColumns<any>;
  label: L;
  menu: "config" | "accounting";
  searchColumns: string[];
  fields: Field[];
  /** এই কলামে মান থাকলে রেকর্ড ডিলিট করা যাবে না (যেমন সিস্টেমের হিসাবের খাত) */
  noDeleteIf?: string;
};

export type ResourceKey =
  | "companies"
  | "warehouses"
  | "item-categories"
  | "authors"
  | "publications"
  | "items"
  | "customers"
  | "suppliers"
  | "accounts";

const F = {
  name: { name: "name", label: { en: "Name", bn: "নাম" }, type: "text", required: true, list: true, maxLength: 200 },
  nameBn: { name: "nameBn", label: { en: "Name (Bangla)", bn: "নাম (বাংলা)" }, type: "text", list: true, maxLength: 200 },
  code: { name: "code", label: { en: "Code", bn: "কোড" }, type: "text", list: true, maxLength: 32 },
  phone: { name: "phone", label: { en: "Phone", bn: "ফোন" }, type: "text", list: true, maxLength: 50 },
  email: { name: "email", label: { en: "Email", bn: "ইমেইল" }, type: "email", maxLength: 200 },
  address: { name: "address", label: { en: "Address", bn: "ঠিকানা" }, type: "textarea" },
  active: { name: "active", label: { en: "Active", bn: "সক্রিয়" }, type: "checkbox", list: true },
} satisfies Record<string, Field>;

export const RESOURCES: Resource[] = [
  {
    key: "companies",
    table: s.companies,
    label: { en: "Company Hierarchy", bn: "কোম্পানি" },
    menu: "config",
    searchColumns: ["name", "code"],
    fields: [
      { ...F.code, required: true },
      F.name,
      F.nameBn,
      { name: "parentId", label: { en: "Parent company", bn: "মূল কোম্পানি" }, type: "select", ref: "companies", list: true },
      F.phone,
      F.address,
      { name: "logoUrl", label: { en: "Logo (shows on printed vouchers)", bn: "লোগো (ভাউচার/ইনভয়েসের প্রিন্টে আসবে)" }, type: "image", maxLength: 1000 },
      F.active,
    ],
  },
  {
    key: "warehouses",
    table: s.warehouses,
    label: { en: "Warehouses", bn: "ওয়্যারহাউস" },
    menu: "config",
    searchColumns: ["name", "code"],
    fields: [
      { ...F.code, required: true },
      F.name,
      F.nameBn,
      { name: "companyId", label: { en: "Company", bn: "কোম্পানি" }, type: "select", ref: "companies", required: true, list: true },
      F.address,
      F.active,
    ],
  },
  {
    key: "item-categories",
    table: s.itemCategories,
    label: { en: "Item Category", bn: "আইটেম ক্যাটাগরি" },
    menu: "config",
    searchColumns: ["name", "nameBn", "code"],
    fields: [
      F.code,
      F.name,
      F.nameBn,
      { name: "parentId", label: { en: "Parent category", bn: "মূল ক্যাটাগরি" }, type: "select", ref: "item-categories", list: true },
      F.active,
    ],
  },
  {
    key: "authors",
    table: s.authors,
    label: { en: "Authors", bn: "লেখক" },
    menu: "config",
    searchColumns: ["name", "nameBn"],
    fields: [F.name, F.nameBn, { name: "bio", label: { en: "Bio", bn: "পরিচিতি" }, type: "textarea" }, F.active],
  },
  {
    key: "publications",
    table: s.publications,
    label: { en: "Publications", bn: "প্রকাশনী" },
    menu: "config",
    searchColumns: ["name", "nameBn"],
    fields: [F.name, F.nameBn, F.phone, F.address, F.active],
  },
  {
    key: "items",
    table: s.items,
    label: { en: "Items", bn: "আইটেম" },
    menu: "accounting",
    searchColumns: ["name", "nameBn", "sku", "barcode", "isbn"],
    fields: [
      { name: "sku", label: { en: "SKU", bn: "SKU" }, type: "text", required: true, list: true, maxLength: 64 },
      { name: "name", label: { en: "Name", bn: "নাম" }, type: "text", required: true, list: true, maxLength: 300 },
      { name: "nameBn", label: { en: "Name (Bangla)", bn: "নাম (বাংলা)" }, type: "text", maxLength: 300 },
      { name: "barcode", label: { en: "Barcode", bn: "বারকোড" }, type: "text", maxLength: 64 },
      { name: "isbn", label: { en: "ISBN", bn: "ISBN" }, type: "text", maxLength: 32 },
      { name: "categoryId", label: { en: "Category", bn: "ক্যাটাগরি" }, type: "select", ref: "item-categories", list: true },
      { name: "authorId", label: { en: "Author", bn: "লেখক" }, type: "select", ref: "authors", list: true },
      { name: "publicationId", label: { en: "Publication", bn: "প্রকাশনী" }, type: "select", ref: "publications" },
      { name: "unit", label: { en: "Unit", bn: "একক" }, type: "text", required: true, maxLength: 16 },
      { name: "purchasePrice", label: { en: "Purchase price", bn: "ক্রয়মূল্য" }, type: "money", list: true },
      { name: "salePrice", label: { en: "Sale price", bn: "বিক্রয়মূল্য" }, type: "money", list: true },
      { name: "reorderLevel", label: { en: "Reorder level", bn: "রিঅর্ডার লেভেল" }, type: "int" },
      { name: "isEcommerce", label: { en: "Show in e-commerce", bn: "ই-কমার্সে দেখাবে" }, type: "checkbox", list: true },
      F.active,
    ],
  },
  {
    key: "customers",
    table: s.customers,
    label: { en: "Customers", bn: "কাস্টমার" },
    menu: "accounting",
    searchColumns: ["name", "phone", "code"],
    fields: [
      F.code,
      F.name,
      F.phone,
      F.email,
      F.address,
      { name: "openingBalance", label: { en: "Opening balance", bn: "প্রারম্ভিক বকেয়া" }, type: "money", list: true },
      { name: "creditLimit", label: { en: "Credit limit", bn: "ক্রেডিট লিমিট" }, type: "money" },
      F.active,
    ],
  },
  {
    key: "suppliers",
    table: s.suppliers,
    label: { en: "Suppliers", bn: "সাপ্লায়ার" },
    menu: "accounting",
    searchColumns: ["name", "phone", "code"],
    fields: [
      F.code,
      F.name,
      F.phone,
      F.email,
      F.address,
      { name: "openingBalance", label: { en: "Opening balance", bn: "প্রারম্ভিক পাওনা" }, type: "money", list: true },
      F.active,
    ],
  },
  {
    key: "accounts",
    table: s.accounts,
    label: { en: "Chart of Accounts", bn: "হিসাবের খাত" },
    menu: "accounting",
    searchColumns: ["name", "nameBn", "code"],
    noDeleteIf: "sysKey",
    fields: [
      { name: "code", label: { en: "Code", bn: "কোড" }, type: "text", required: true, list: true, maxLength: 20 },
      { name: "name", label: { en: "Name", bn: "নাম" }, type: "text", required: true, list: true, maxLength: 150 },
      { name: "nameBn", label: { en: "Name (Bangla)", bn: "নাম (বাংলা)" }, type: "text", list: true, maxLength: 150 },
      {
        name: "type",
        label: { en: "Type", bn: "ধরন" },
        type: "enum",
        required: true,
        list: true,
        options: [
          { value: "asset", label: { en: "Asset", bn: "সম্পদ" } },
          { value: "liability", label: { en: "Liability", bn: "দায়" } },
          { value: "equity", label: { en: "Equity", bn: "মূলধন" } },
          { value: "income", label: { en: "Income", bn: "আয়" } },
          { value: "expense", label: { en: "Expense", bn: "খরচ" } },
        ],
      },
      { name: "isCash", label: { en: "Cash / bank / mobile wallet", bn: "নগদ / ব্যাংক / মোবাইল ওয়ালেট" }, type: "checkbox", list: true },
      { name: "active", label: { en: "Active", bn: "সক্রিয়" }, type: "checkbox", list: true },
    ],
  },
];

export function getResource(key: string): Resource | undefined {
  return RESOURCES.find((r) => r.key === key);
}
