import { cookies } from "next/headers";
import type { Lang } from "./i18n-core";

export * from "./i18n-core";

export const LANG_COOKIE = "lang";

const dict = {
  appName: { en: "WIL ERP", bn: "WIL ERP" },
  login: { en: "Log in", bn: "লগইন" },
  logout: { en: "Log out", bn: "লগআউট" },
  username: { en: "Username", bn: "ইউজারনেম" },
  password: { en: "Password", bn: "পাসওয়ার্ড" },
  badLogin: { en: "Wrong username or password", bn: "ইউজারনেম বা পাসওয়ার্ড ভুল" },
  dashboard: { en: "Dashboard", bn: "ড্যাশবোর্ড" },
  search: { en: "Search", bn: "খুঁজুন" },
  add: { en: "Add new", bn: "নতুন যোগ" },
  edit: { en: "Edit", bn: "এডিট" },
  save: { en: "Save", bn: "সেভ" },
  cancel: { en: "Cancel", bn: "বাতিল" },
  delete: { en: "Delete", bn: "ডিলিট" },
  confirmDelete: { en: "Delete this record?", bn: "এই রেকর্ডটি ডিলিট করবেন?" },
  yes: { en: "Yes", bn: "হ্যাঁ" },
  no: { en: "No", bn: "না" },
  none: { en: "— none —", bn: "— কোনোটি না —" },
  prev: { en: "Previous", bn: "আগের" },
  next: { en: "Next", bn: "পরের" },
  noRows: { en: "No records found", bn: "কোনো রেকর্ড পাওয়া যায়নি" },
  saved: { en: "Saved", bn: "সেভ হয়েছে" },
  deleted: { en: "Deleted", bn: "ডিলিট হয়েছে" },
  denied: { en: "You do not have permission for that page", bn: "ওই পেইজের পারমিশন আপনার নেই" },
  welcome: { en: "Welcome", bn: "স্বাগতম" },
  required: { en: "is required", bn: "আবশ্যক" },
  invalidNumber: { en: "must be a valid number", bn: "সঠিক সংখ্যা দিন" },
  duplicate: { en: "A record with the same code/name already exists", bn: "একই কোড/নামের রেকর্ড আগে থেকেই আছে" },
  inUse: {
    en: "This record is used elsewhere — deactivate it instead of deleting",
    bn: "এই রেকর্ড অন্য জায়গায় ব্যবহৃত — ডিলিট না করে নিষ্ক্রিয় করুন",
  },
  selfParent: { en: "A record cannot be its own parent", bn: "কোনো রেকর্ড নিজের মূল হতে পারে না" },
  users: { en: "Users", bn: "ইউজার" },
  fullName: { en: "Full name", bn: "পুরো নাম" },
  email: { en: "Email", bn: "ইমেইল" },
  phone: { en: "Phone", bn: "ফোন" },
  active: { en: "Active", bn: "সক্রিয়" },
  superadmin: { en: "Super-admin (all permissions)", bn: "সুপার-অ্যাডমিন (সব পারমিশন)" },
  language: { en: "Language", bn: "ভাষা" },
  lastLogin: { en: "Last login", bn: "শেষ লগইন" },
  roles: { en: "Roles", bn: "রোল" },
  role: { en: "Role", bn: "রোল" },
  description: { en: "Description", bn: "বিবরণ" },
  functions: { en: "Functions (permissions)", bn: "ফাংশন (পারমিশন)" },
  companies: { en: "Companies", bn: "কোম্পানি" },
  warehouses: { en: "Warehouses", bn: "ওয়্যারহাউস" },
  passwordHintNew: { en: "At least 8 characters", bn: "কমপক্ষে ৮ অক্ষর" },
  passwordHintEdit: { en: "Leave blank to keep the current password", bn: "না বদলাতে চাইলে ফাঁকা রাখুন" },
  passwordShort: { en: "Password must be at least 8 characters", bn: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে" },
  cannotSelf: {
    en: "You cannot deactivate yourself or remove your own super-admin",
    bn: "নিজেকে নিষ্ক্রিয় বা নিজের সুপার-অ্যাডমিন সরানো যাবে না",
  },
  invalidUsername: {
    en: "Username: 3–64 characters, only a–z, 0–9, dot, dash, underscore",
    bn: "ইউজারনেম: ৩–৬৪ অক্ষর, শুধু a–z, 0–9, ডট, ড্যাশ, আন্ডারস্কোর",
  },
  onlySuper: { en: "Only a super-admin can change a super-admin", bn: "সুপার-অ্যাডমিন শুধু আরেক সুপার-অ্যাডমিন বদলাতে পারে" },
  phase2: {
    en: "Purchase, Sale and Inventory arrive in phase 2.",
    bn: "ক্রয়, বিক্রয় ও ইনভেন্টরি আসবে ধাপ ২-এ।",
  },
} as const;

export type DictKey = keyof typeof dict;

export async function getLang(): Promise<Lang> {
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  if (c === "bn" || c === "en") return c;
  return process.env.DEFAULT_LANG === "en" ? "en" : "bn";
}

export async function getT() {
  const lang = await getLang();
  const t = (k: DictKey) => dict[k][lang];
  return { lang, t };
}
