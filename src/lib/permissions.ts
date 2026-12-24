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
  { code: "transfers.receive", module: "inventory", name: { en: "Warehouse transfers — receive", bn: "ওয়্যারহাউস ট্রান্সফার — গ্রহণ (Receive)" } },
  { code: "requisitions.create", module: "inventory", name: { en: "Requisitions — request books from another warehouse", bn: "রিকুইজিশন — অন্য শাখার কাছে বই চাওয়া" } },
  { code: "requisitions.approve", module: "inventory", name: { en: "Requisitions — send / reject incoming requests", bn: "রিকুইজিশন — আগত চাহিদা পাঠানো / প্রত্যাখ্যান" } },
  { code: "sales.view", module: "sale", name: { en: "Sales — view", bn: "বিক্রয় — দেখা" } },
  { code: "sales.create", module: "sale", name: { en: "Sales — add", bn: "বিক্রয় — নতুন যোগ" } },
  { code: "sales.modify", module: "sale", name: { en: "Sales — modify / void", bn: "বিক্রয় — পরিবর্তন / বাতিল" } },
  { code: "sales.return", module: "sale", name: { en: "Sale returns", bn: "বিক্রয় ফেরত" } },
  { code: "chat.use", module: "sale", name: { en: "Chat inbox", bn: "চ্যাট ইনবক্স" } },
  // ধাপ ৩
  { code: "vouchers.view", module: "accounting", name: { en: "Receipts, payments, expenses — view", bn: "আদায়, পরিশোধ, খরচ — দেখা" } },
  { code: "vouchers.create", module: "accounting", name: { en: "Receipts, payments, expenses — add", bn: "আদায়, পরিশোধ, খরচ — নতুন যোগ" } },
  { code: "vouchers.void", module: "accounting", name: { en: "Vouchers — void", bn: "ভাউচার বাতিল" } },
  { code: "transactions.view", module: "accounting", name: { en: "Transactions (all journal entries) — view", bn: "লেনদেন (সব জার্নাল এন্ট্রি) — দেখা" } },
  { code: "transactions.manage", module: "accounting", name: { en: "Transactions — edit / delete", bn: "লেনদেন — এডিট / মুছে ফেলা" } },
  { code: "journals.manage", module: "accounting", name: { en: "Manual journal / opening balances", bn: "ম্যানুয়াল জার্নাল / শুরুর ব্যালান্স" } },
  { code: "installments.view", module: "accounting", name: { en: "Installments — view", bn: "কিস্তি — দেখা" } },
  { code: "installments.manage", module: "accounting", name: { en: "Installments — create / close", bn: "কিস্তি — তৈরি / বন্ধ" } },
  // বই প্রোডাকশন (sql/production.sql)
  { code: "production.view", module: "production", name: { en: "Production — view", bn: "প্রোডাকশন — দেখা" } },
  { code: "production.work", module: "production", name: { en: "Production — orders, jobs and bills", bn: "প্রোডাকশন — অর্ডার, কাজ ও বিল লেখা" } },
  { code: "production.quote", module: "production", name: { en: "Production — cost estimate and quotation", bn: "প্রোডাকশন — খরচের হিসাব ও কোটেশন" } },
  { code: "production.send", module: "production", name: { en: "Production — send books to warehouse", bn: "প্রোডাকশন — বই গুদামে পাঠানো" } },
  { code: "production.delete", module: "production", name: { en: "Production — delete entries / close orders", bn: "প্রোডাকশন — লেখা মোছা ও অর্ডার বন্ধ" } },
  { code: "reports.view", module: "report", name: { en: "Reports (ledger, P&L, balance sheet…)", bn: "রিপোর্ট (লেজার, লাভ-ক্ষতি, ব্যালান্স শিট…)" } },
];

/** প্রতিটা রিসোর্সের জন্য চারটা আলাদা ফাংশন: দেখা (.view) · নতুন যোগ (.create) · এডিট (.edit) · ডিলিট (.delete) */
export const FUNCTIONS: FunctionDef[] = [
  ...SPECIAL,
  ...RESOURCES.flatMap((r) => [
    { code: `${r.key}.view`, module: r.menu, name: { en: `${r.label.en} — view`, bn: `${r.label.bn} — দেখা` } },
    { code: `${r.key}.create`, module: r.menu, name: { en: `${r.label.en} — add`, bn: `${r.label.bn} — নতুন যোগ` } },
    { code: `${r.key}.edit`, module: r.menu, name: { en: `${r.label.en} — edit`, bn: `${r.label.bn} — এডিট` } },
    { code: `${r.key}.delete`, module: r.menu, name: { en: `${r.label.en} — delete`, bn: `${r.label.bn} — ডিলিট` } },
  ]),
];

export const ALL_FUNCTION_CODES = FUNCTIONS.map((f) => f.code);

export const MODULE_LABELS: Record<string, L> = {
  general: { en: "General", bn: "সাধারণ" },
  config: { en: "Config", bn: "কনফিগ" },
  accounting: { en: "Accounting", bn: "হিসাব" },
  purchase: { en: "Purchase", bn: "ক্রয়" },
  production: { en: "Production", bn: "প্রোডাকশন" },
  inventory: { en: "Inventory", bn: "ইনভেন্টরি" },
  sale: { en: "Sale", bn: "বিক্রয়" },
  report: { en: "Report", bn: "রিপোর্ট" },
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
      { href: "/config/backup", perm: "users.manage", label: { en: "Backup", bn: "ব্যাকআপ (Google Drive)" } },
      ...RESOURCES.filter((r) => r.menu === "config").map((r) => ({
        // লেখক ও প্রকাশনীর নিজস্ব পেইজ (ছবি, পরিচিতি, ডুপ্লিকেট মেলানো)
        href: r.key === "authors" || r.key === "publications" ? `/catalog/${r.key}` : r.key === "item-categories" ? "/categories" : `/m/${r.key}`,
        perm: `${r.key}.view`,
        label: r.label,
      })),
    ],
  },
  {
    key: "accounting",
    label: MODULE_LABELS.accounting,
    items: [
      // সাপ্লায়ার আলাদা মেনু নয় — কাস্টমার / সাপ্লায়ার এক পেইজে
      ...RESOURCES.filter((r) => r.menu === "accounting" && r.key !== "suppliers").map((r) => ({
        // আইটেমের নিজস্ব পেইজ আছে (Items Management)
        href: r.key === "items" ? "/items" : r.key === "customers" ? "/contacts" : `/m/${r.key}`,
        perm: `${r.key}.view`,
        label: r.key === "customers" ? { en: "Customers / Suppliers", bn: "কাস্টমার / সাপ্লায়ার" } : r.label,
      })),
      { href: "/collect", perm: "reports.view", label: { en: "Collections (who to call)", bn: "আদায় সহকারী (আজ কাকে ফোন করবেন)" } },
      { href: "/transactions", perm: "transactions.view", label: { en: "Transactions", bn: "লেনদেন (Transactions)" } },
      { href: "/receives", perm: "vouchers.view", label: { en: "Receives", bn: "আদায় (Receive)" } },
      { href: "/collection-discounts", perm: "vouchers.view", label: { en: "Collection Discounts", bn: "আদায়ে ছাড় (কাস্টমার)" } },
      { href: "/payments", perm: "vouchers.view", label: { en: "Payments", bn: "পরিশোধ (Payment)" } },
      { href: "/supplier-commissions", perm: "vouchers.view", label: { en: "Supplier Commissions", bn: "সাপ্লায়ার কমিশন / ছাড়" } },
      { href: "/expenses", perm: "vouchers.view", label: { en: "Expenses", bn: "খরচ (Expense)" } },
      { href: "/incomes", perm: "vouchers.view", label: { en: "Incomes", bn: "অন্যান্য আয় (Income)" } },
      { href: "/cash-transfers", perm: "vouchers.view", label: { en: "Bank/Cash Transfers", bn: "ক্যাশ/ব্যাংক ট্রান্সফার" } },
      { href: "/loans", perm: "vouchers.view", label: { en: "Loans", bn: "ঋণ (Loan)" } },
      { href: "/refunds", perm: "vouchers.view", label: { en: "Refunds", bn: "রিফান্ড (টাকা ফেরত)" } },
      { href: "/writeoffs", perm: "vouchers.view", label: { en: "Write-off (bad debt)", bn: "রাইট-অফ (অনাদায়ী বাকি)" } },
      { href: "/installments", perm: "installments.view", label: { en: "Installments", bn: "কিস্তি" } },
    ],
  },
  {
    key: "purchase",
    label: MODULE_LABELS.purchase,
    items: [
      { href: "/purchases", perm: "purchases.view", label: { en: "Search Purchase", bn: "ক্রয় তালিকা" } },
      { href: "/purchases/new", perm: "purchases.create", label: { en: "Add Purchase", bn: "নতুন ক্রয়" } },
      { href: "/purchases/orders", perm: "purchases.view", label: { en: "Purchase Demand List", bn: "ক্রয়ের চাহিদা তালিকা" } },
      { href: "/purchases/returns", perm: "purchases.view", label: { en: "Purchase Returns", bn: "ক্রয় ফেরত তালিকা" } },
      { href: "/purchases/returns/supplier", perm: "purchases.return", label: { en: "Supplier Return (multi-purchase)", bn: "সাপ্লায়ার ধরে ফেরত" } },
    ],
  },
  {
    key: "production",
    label: MODULE_LABELS.production,
    items: [
      { href: "/production/today", perm: "production.view", label: { en: "Today", bn: "আজ যা দেখবেন" } },
      { href: "/production", perm: "production.view", label: { en: "Production Orders", bn: "প্রোডাকশন অর্ডার" } },
      { href: "/production/quotes", perm: "production.quote", label: { en: "Estimates & Quotations", bn: "খরচের হিসাব ও কোটেশন" } },
      { href: "/production/rates", perm: "production.quote", label: { en: "Rate Items", bn: "দরের তালিকা (কাগজ, ছাপা, বাঁধাই…)" } },
      { href: "/production/schedule", perm: "production.view", label: { en: "Schedule", bn: "সময়সূচি" } },
      { href: "/production/paper", perm: "production.view", label: { en: "Paper", bn: "কাগজ (হাতে কত, কিনতে কত)" } },
      { href: "/production/reprint", perm: "production.quote", label: { en: "Reprint Planner", bn: "কোন বই আবার ছাপব" } },
      { href: "/production/profit", perm: "production.quote", label: { en: "Estimate vs Actual", bn: "আসল লাভ (আন্দাজ আর আসল)" } },
      { href: "/production/new", perm: "production.work", label: { en: "New Production Order", bn: "নতুন অর্ডার" } },
      { href: "/production/opening", perm: "production.work", label: { en: "Opening Plates & Parts", bn: "আগের প্লেট ও জমা মাল তোলা" } },
      { href: "/production/stock", perm: "production.view", label: { en: "Work-in-progress Stock", bn: "মধ্যবর্তী স্টক (ভিতর, কভার)" } },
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
      { href: "/transfers/receive", perm: "transfers.receive", label: { en: "Warehouse Receive", bn: "ট্রান্সফার গ্রহণ (Receive)" } },
      { href: "/fairs", perm: "transfers.receive", label: { en: "Book Fairs", bn: "বইমেলা" } },
      { href: "/requisitions", perm: "requisitions.create", label: { en: "Requisitions", bn: "রিকুইজিশন (চাহিদাপত্র)" } },
      { href: "/requisitions?box=in", perm: "requisitions.approve", label: { en: "Incoming Requisitions", bn: "আগত রিকুইজিশন" } },
    ],
  },
  {
    key: "sale",
    label: MODULE_LABELS.sale,
    items: [
      { href: "/sales", perm: "sales.view", label: { en: "Search Sale", bn: "বিক্রয় তালিকা" } },
      { href: "/sales/new", perm: "sales.create", label: { en: "Add Sale", bn: "নতুন বিক্রয়" } },
      { href: "/sales/drafts", perm: "sales.create", label: { en: "Orders & Drafts", bn: "অর্ডার ও ড্রাফট" } },
      { href: "/chat", perm: "chat.use", label: { en: "Chat Inbox (Messenger)", bn: "চ্যাট ইনবক্স (Messenger)" } },
      { href: "/courier", perm: "sales.view", label: { en: "Courier (Steadfast)", bn: "কুরিয়ার (Steadfast)" } },
      { href: "/sales/returns", perm: "sales.view", label: { en: "Sale Returns", bn: "বিক্রয় ফেরত তালিকা" } },
      { href: "/sales/returns/customer", perm: "sales.return", label: { en: "Customer Return (multi-invoice)", bn: "কাস্টমার ধরে ফেরত" } },
    ],
  },
  {
    key: "report",
    label: MODULE_LABELS.report,
    items: [
      { href: "/reports/ledger", perm: "reports.view", label: { en: "Ledger", bn: "লেজার" } },
      { href: "/challans", perm: "sales.view", label: { en: "Challans", bn: "চালান (ইনভয়েস · ডেলিভারি চালান · ৮০ মিমি)" } },
      { href: "/collect", perm: "reports.view", label: { en: "Collection", bn: "দেনা-পাওনা ও আদায় (বাকি, অগ্রিম, ঋণ)" } },
      { href: "/reports/dues", perm: "reports.view", label: { en: "Dues (receivable / payable)", bn: "বাকি / দেনার তালিকা" } },
      { href: "/reports/cash-flow", perm: "reports.view", label: { en: "Cash Flow Statement", bn: "ক্যাশ ফ্লো স্টেটমেন্ট" } },
      { href: "/reports/sales", perm: "reports.view", label: { en: "Sales report", bn: "বিক্রয় রিপোর্ট" } },
      { href: "/reports/purchases", perm: "reports.view", label: { en: "Purchase report", bn: "ক্রয় রিপোর্ট" } },
      { href: "/reports/loans", perm: "reports.view", label: { en: "Loans & advances", bn: "ঋণ ও অগ্রিমের হিসাব" } },
      { href: "/reports/trial-balance", perm: "reports.view", label: { en: "Trial Balance", bn: "ট্রায়াল ব্যালান্স" } },
      { href: "/reports/profit-loss", perm: "reports.view", label: { en: "Profit & Loss", bn: "লাভ-ক্ষতি" } },
      { href: "/reports/balance-sheet", perm: "reports.view", label: { en: "Balance Sheet", bn: "ব্যালান্স শিট" } },
      { href: "/reports/summary", perm: "reports.view", label: { en: "Business summary", bn: "ব্যবসার সারসংক্ষেপ" } },
    ],
  },
];
