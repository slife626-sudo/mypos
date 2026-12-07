import { RESOURCES } from "./resources";
import type { L } from "./i18n-core";

export type FunctionDef = { code: string; module: string; name: L };

/** বিশেষ (রিসোর্স-বহির্ভূত) ফাংশন কোড */
const SPECIAL: FunctionDef[] = [
  { code: "dashboard.view", module: "general", name: { en: "View dashboard", bn: "ড্যাশবোর্ড দেখা" } },
  { code: "users.manage", module: "config", name: { en: "Manage users", bn: "ইউজার ব্যবস্থাপনা" } },
  { code: "roles.manage", module: "config", name: { en: "Manage roles & functions", bn: "রোল ও ফাংশন ব্যবস্থাপনা" } },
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
      href: `/m/${r.key}`,
      perm: `${r.key}.view`,
      label: r.label,
    })),
  },
];
