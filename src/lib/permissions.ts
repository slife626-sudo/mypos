import { RESOURCES } from "./resources";
import type { L } from "./i18n-core";

export type FunctionDef = { code: string; module: string; name: L };

/** বিশেষ (রিসোর্স-বহির্ভূত) ফাংশন কোড */
const SPECIAL: FunctionDef[] = [
  { code: "dashboard.view", module: "general", name: { en: "View dashboard", bn: "ড্যাশবোর্ড দেখা" } },
  { code: "users.manage", module: "config", name: { en: "Manage users", bn: "ইউজার ব্যবস্থাপনা" } },
  { code: "roles.manage", module: "config", name: { en: "Manage roles & functions", bn: "রোল ও ফাংশন ব্যবস্থাপনা" } },
  // ধাপ ২
  { code: "purchases.view", module: "purchase", name: { en: "Purchases — view", bn: "ক্রয় — দেখা" } },
  { code: "purchases.create", module: "purchase", name: { en: "Purchases — add", bn: "ক্রয় — নতুন যোগ" } },
  { code: "purchases.return", module: "purchase", name: { en: "Purchase returns", bn: "ক্রয় ফেরত" } },
  { code: "inventory.view", module: "inventory", name: { en: "Inventory — view stock", bn: "ইনভেন্টরি — স্টক দেখা" } },
  { code: "inventory.adjust", module: "inventory", name: { en: "Stock adjustment / opening stock", bn: "স্টক সমন্বয় / ওপেনিং স্টক" } },
  { code: "transfers.manage", module: "inventory", name: { en: "Warehouse transfers", bn: "ওয়্যারহাউস ট্রান্সফার" } },
  { code: "sales.view", module: "sale", name: { en: "Sales — view", bn: "বিক্রয় — দেখা" } },
  { code: "sales.create", module: "sale", name: { en: "Sales — add", bn: "বিক্রয় — নতুন যোগ" } },
  { code: "sales.modify", module: "sale", name: { en: "Sales — modify / void", bn: "বিক্রয় — পরিবর্তন / বাতিল" } },
  { code: "sales.return", module: "sale", name: { en: "Sale returns", bn: "বিক্রয় ফেরত" } },
];

/** প্রতিটা রিসোর্সের জন্য দুটো ফাংশন: দেখা (.view) আর যোগ/এডিট/ডিলিট (.edit) */
export const FUNCTIONS: FunctionDef[] = [
  ...SPECIAL,
  ...RESOURCES.flatMap((r) => [
    {
      code: `${r.key}.view`,
      module: r.menu,
      name: { en: `${r.label.en} — view`, bn: `${r.label.bn} — দেখা` },
    },
    {
      code: `${r.key}.edit`,
      module: r.menu,
      name: { en: `${r.label.en} — add/edit/delete`, bn: `${r.label.bn} — যোগ/এডিট/ডিলিট` },
    },
  ]),
];

export const ALL_FUNCTION_CODES = FUNCTIONS.map((f) => f.code);

export const MODULE_LABELS: Record<string, L> = {
  general: { en: "General", bn: "সাধারণ" },
  config: { en: "Config", bn: "কনফিগ" },
  accounting: { en: "Accounting", bn: "হিসাব" },
  purchase: { en: "Purchase", bn: "ক্রয়" },
  inventory: { en: "Inventory", bn: "ইনভেন্টরি" },
  sale: { en: "Sale", bn: "বিক্রয়" },
};

export type MenuItem = { href: string; perm: string; label: L };
export type MenuGroup = { key: string; label: L; items: MenuItem[] };

/** নেভবার মেনু — ইউজারের পারমিশন অনুযায়ী ফিল্টার হয়ে দেখাবে */
export const MENU: MenuGroup[] = [
  {
    key: "config",
    label: MODULE_LABELS.config,
    items: [
      { href: "/config/users", perm: "users.manage", label: { en: "Users", bn: "ইউজার" } },
      { href: "/config/roles", perm: "roles.manage", label: { en: "Roles & Functions", bn: "রোল ও ফাংশন" } },
      ...RESOURCES.filter((r) => r.menu === "config").map((r) => ({
        href: `/m/${r.key}`,
        perm: `${r.key}.view`,
        label: r.label,
      })),
    ],
  },
  {
    key: "accounting",
    label: MODULE_LABELS.accounting,
    items: RESOURCES.filter((r) => r.menu === "accounting").map((r) => ({
      // আইটেমের নিজস্ব পেইজ আছে (Items Management)
      href: r.key === "items" ? "/items" : `/m/${r.key}`,
      perm: `${r.key}.view`,
      label: r.label,
    })),
  },
  {
    key: "purchase",
    label: MODULE_LABELS.purchase,
    items: [
      { href: "/purchases", perm: "purchases.view", label: { en: "Search Purchase", bn: "ক্রয় তালিকা" } },
      { href: "/purchases/new", perm: "purchases.create", label: { en: "Add Purchase", bn: "নতুন ক্রয়" } },
      { href: "/purchases/returns", perm: "purchases.view", label: { en: "Purchase Returns", bn: "ক্রয় ফেরত তালিকা" } },
    ],
  },
  {
    key: "inventory",
    label: MODULE_LABELS.inventory,
    items: [
      { href: "/inventory", perm: "inventory.view", label: { en: "Stock", bn: "স্টক" } },
      { href: "/inventory?low=1", perm: "inventory.view", label: { en: "Low Stock / Reorder", bn: "কম স্টক / রিঅর্ডার" } },
      { href: "/inventory/adjustments", perm: "inventory.adjust", label: { en: "Stock Adjustments", bn: "স্টক সমন্বয়" } },
      { href: "/transfers", perm: "transfers.manage", label: { en: "Warehouse Transfers", bn: "ওয়্যারহাউস ট্রান্সফার" } },
    ],
  },
  {
    key: "sale",
    label: MODULE_LABELS.sale,
    items: [
      { href: "/sales", perm: "sales.view", label: { en: "Search Sale", bn: "বিক্রয় তালিকা" } },
      { href: "/sales/new", perm: "sales.create", label: { en: "Add Sale", bn: "নতুন বিক্রয়" } },
      { href: "/sales/returns", perm: "sales.view", label: { en: "Sale Returns", bn: "বিক্রয় ফেরত তালিকা" } },
    ],
  },
];
