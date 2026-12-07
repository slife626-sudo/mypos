import {
  pgTable,
  serial,
  integer,
  varchar,
  text,
  boolean,
  numeric,
  timestamp,
  primaryKey,
  index,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

/**
 * ধাপ ১ — ভিত্তি স্কিমা।
 * প্রতিটা মূল টেবিলে `legacy_id` রাখা হয়েছে, যাতে পুরনো WIL RaniBazar (MySQL)
 * থেকে ডেটা আনার সময় পুরনো আইডি ধরে সম্পর্ক মেলানো যায়।
 */

const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/* ───────────── সংগঠন ───────────── */

export const companies = pgTable(
  "companies",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    parentId: integer("parent_id").references((): AnyPgColumn => companies.id, { onDelete: "restrict" }),
    code: varchar("code", { length: 32 }).notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    nameBn: varchar("name_bn", { length: 200 }),
    phone: varchar("phone", { length: 50 }),
    address: text("address"),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [uniqueIndex("companies_code_uq").on(t.code), index("companies_legacy_idx").on(t.legacyId)],
);

export const warehouses = pgTable(
  "warehouses",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    code: varchar("code", { length: 32 }).notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    nameBn: varchar("name_bn", { length: 200 }),
    address: text("address"),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [uniqueIndex("warehouses_code_uq").on(t.code), index("warehouses_legacy_idx").on(t.legacyId)],
);

/* ───────────── ইউজার, রোল, ফাংশন (পারমিশন) ───────────── */

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    username: varchar("username", { length: 64 }).notNull(),
    fullName: varchar("full_name", { length: 200 }).notNull(),
    email: varchar("email", { length: 200 }),
    phone: varchar("phone", { length: 50 }),
    passwordHash: varchar("password_hash", { length: 200 }).notNull(),
    isSuperadmin: boolean("is_superadmin").default(false).notNull(),
    preferredLang: varchar("preferred_lang", { length: 2 }).default("bn").notNull(),
    active: boolean("active").default(true).notNull(),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    ...timestamps(),
  },
  (t) => [uniqueIndex("users_username_uq").on(t.username)],
);

export const roles = pgTable(
  "roles",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    description: text("description"),
    ...timestamps(),
  },
  (t) => [uniqueIndex("roles_name_uq").on(t.name)],
);

/** বর্তমান সিস্টেমের "Functions" — প্রতিটা কাজের একটা কোড, যেমন `items.edit` */
export const functionCodes = pgTable("function_codes", {
  code: varchar("code", { length: 64 }).primaryKey(),
  module: varchar("module", { length: 32 }).notNull(),
  nameEn: varchar("name_en", { length: 200 }).notNull(),
  nameBn: varchar("name_bn", { length: 200 }).notNull(),
});

export const roleFunctions = pgTable(
  "role_functions",
  {
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    functionCode: varchar("function_code", { length: 64 })
      .notNull()
      .references(() => functionCodes.code, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.functionCode] })],
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })],
);

/** Company Assign — ইউজার কোন কোম্পানির ডেটা দেখতে পারবে */
export const userCompanies = pgTable(
  "user_companies",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.companyId] })],
);

/** Warehouse Assignment — ইউজার কোন গুদামে কাজ করতে পারবে */
export const userWarehouses = pgTable(
  "user_warehouses",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    warehouseId: integer("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.warehouseId] })],
);

/* ───────────── ক্যাটালগ ───────────── */

export const itemCategories = pgTable(
  "item_categories",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    parentId: integer("parent_id").references((): AnyPgColumn => itemCategories.id, { onDelete: "restrict" }),
    code: varchar("code", { length: 32 }),
    name: varchar("name", { length: 200 }).notNull(),
    nameBn: varchar("name_bn", { length: 200 }),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [index("item_categories_legacy_idx").on(t.legacyId)],
);

export const authors = pgTable(
  "authors",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    name: varchar("name", { length: 200 }).notNull(),
    nameBn: varchar("name_bn", { length: 200 }),
    bio: text("bio"),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [index("authors_name_idx").on(t.name), index("authors_legacy_idx").on(t.legacyId)],
);

export const publications = pgTable(
  "publications",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    name: varchar("name", { length: 200 }).notNull(),
    nameBn: varchar("name_bn", { length: 200 }),
    phone: varchar("phone", { length: 50 }),
    address: text("address"),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [index("publications_name_idx").on(t.name), index("publications_legacy_idx").on(t.legacyId)],
);

export const items = pgTable(
  "items",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    sku: varchar("sku", { length: 64 }).notNull(),
    barcode: varchar("barcode", { length: 64 }),
    isbn: varchar("isbn", { length: 32 }),
    name: varchar("name", { length: 300 }).notNull(),
    nameBn: varchar("name_bn", { length: 300 }),
    categoryId: integer("category_id").references(() => itemCategories.id, { onDelete: "restrict" }),
    authorId: integer("author_id").references(() => authors.id, { onDelete: "restrict" }),
    publicationId: integer("publication_id").references(() => publications.id, { onDelete: "restrict" }),
    unit: varchar("unit", { length: 16 }).default("pcs").notNull(),
    purchasePrice: numeric("purchase_price", { precision: 14, scale: 2 }).default("0").notNull(),
    salePrice: numeric("sale_price", { precision: 14, scale: 2 }).default("0").notNull(),
    reorderLevel: integer("reorder_level").default(0).notNull(),
    isEcommerce: boolean("is_ecommerce").default(false).notNull(),
    imageUrl: text("image_url"),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("items_sku_uq").on(t.sku),
    index("items_barcode_idx").on(t.barcode),
    index("items_name_idx").on(t.name),
    index("items_legacy_idx").on(t.legacyId),
  ],
);

/* ───────────── পার্টি ───────────── */

export const customers = pgTable(
  "customers",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    code: varchar("code", { length: 32 }),
    name: varchar("name", { length: 200 }).notNull(),
    phone: varchar("phone", { length: 50 }),
    email: varchar("email", { length: 200 }),
    address: text("address"),
    openingBalance: numeric("opening_balance", { precision: 14, scale: 2 }).default("0").notNull(),
    creditLimit: numeric("credit_limit", { precision: 14, scale: 2 }).default("0").notNull(),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [
    index("customers_name_idx").on(t.name),
    index("customers_phone_idx").on(t.phone),
    index("customers_legacy_idx").on(t.legacyId),
  ],
);

export const suppliers = pgTable(
  "suppliers",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    code: varchar("code", { length: 32 }),
    name: varchar("name", { length: 200 }).notNull(),
    phone: varchar("phone", { length: 50 }),
    email: varchar("email", { length: 200 }),
    address: text("address"),
    openingBalance: numeric("opening_balance", { precision: 14, scale: 2 }).default("0").notNull(),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [
    index("suppliers_name_idx").on(t.name),
    index("suppliers_legacy_idx").on(t.legacyId),
  ],
);
