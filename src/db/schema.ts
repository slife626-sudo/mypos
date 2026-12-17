import {
  pgTable,
  serial,
  integer,
  varchar,
  text,
  boolean,
  numeric,
  timestamp,
  date,
  jsonb,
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
    /** লোগো (ভাউচার/ইনভয়েসের প্রিন্টে) — sql/company-logo.sql */
    logoUrl: varchar("logo_url", { length: 1000 }),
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
    /** sql/categories-pro.sql */
    slug: varchar("slug", { length: 150 }),
    imageUrl: varchar("image_url", { length: 1000 }),
    description: text("description"),
    sortOrder: integer("sort_order").default(0).notNull(),
    isFeatured: boolean("is_featured").default(false).notNull(),
    /** কোন বিল্ট-ইন ফিল্ড দেখাবে (লেখক, প্রকাশনী …); null = প্যারেন্ট থেকে — sql/category-fields-web.sql */
    builtinFields: jsonb("builtin_fields").$type<string[]>(),
    showOnWeb: boolean("show_on_web").default(true).notNull(),
    showInMenu: boolean("show_in_menu").default(false).notNull(),
    seoTitle: varchar("seo_title", { length: 200 }),
    seoDescription: varchar("seo_description", { length: 500 }),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [index("item_categories_legacy_idx").on(t.legacyId)],
);

/** ক্যাটাগরির নিজস্ব ফিল্ড (সাব-ক্যাটাগরি উত্তরাধিকারসূত্রে পায়) */
export const categoryFields = pgTable("category_fields", {
  id: serial("id").primaryKey(),
  categoryId: integer("category_id")
    .notNull()
    .references((): AnyPgColumn => itemCategories.id, { onDelete: "cascade" }),
  key: varchar("key", { length: 50 }).notNull(),
  labelBn: varchar("label_bn", { length: 100 }).notNull(),
  labelEn: varchar("label_en", { length: 100 }),
  fieldType: varchar("field_type", { length: 20 }).default("text").notNull(),
  options: text("options"),
  unit: varchar("unit", { length: 20 }),
  placeholder: varchar("placeholder", { length: 150 }),
  help: varchar("help", { length: 300 }),
  required: boolean("required").default(false).notNull(),
  showOnWeb: boolean("show_on_web").default(true).notNull(),
  filterable: boolean("filterable").default(false).notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  active: boolean("active").default(true).notNull(),
  ...timestamps(),
});

/** ওয়েবসাইটের সেকশন */
export const webSections = pgTable("web_sections", {
  id: serial("id").primaryKey(),
  titleBn: varchar("title_bn", { length: 150 }).notNull(),
  titleEn: varchar("title_en", { length: 150 }),
  slug: varchar("slug", { length: 120 }).notNull(),
  placement: varchar("placement", { length: 30 }).default("home").notNull(),
  source: varchar("source", { length: 20 }).default("category").notNull(),
  categoryId: integer("category_id").references((): AnyPgColumn => itemCategories.id, { onDelete: "set null" }),
  includeSub: boolean("include_sub").default(true).notNull(),
  sortBy: varchar("sort_by", { length: 20 }).default("newest").notNull(),
  itemLimit: integer("item_limit").default(12).notNull(),
  layout: varchar("layout", { length: 20 }).default("carousel").notNull(),
  inStockOnly: boolean("in_stock_only").default(false).notNull(),
  bannerUrl: varchar("banner_url", { length: 1000 }),
  linkUrl: varchar("link_url", { length: 500 }),
  startsOn: date("starts_on"),
  endsOn: date("ends_on"),
  sortOrder: integer("sort_order").default(0).notNull(),
  active: boolean("active").default(true).notNull(),
  /** sql/web-home.sql — ভরসার স্ট্রিপের লেখা, গ্রিডে কয়টা সাব ইত্যাদি */
  settings: jsonb("settings"),
  ...timestamps(),
});

/** sql/web-home.sql — হোমপেইজ স্লাইডার / ক্যাটাগরি পাতার ব্যানার */
export const webBanners = pgTable("web_banners", {
  id: serial("id").primaryKey(),
  titleBn: varchar("title_bn", { length: 200 }).notNull(),
  subtitle: varchar("subtitle", { length: 300 }),
  tag: varchar("tag", { length: 60 }),
  imageUrl: varchar("image_url", { length: 1000 }),
  mobileImageUrl: varchar("mobile_image_url", { length: 1000 }),
  linkUrl: varchar("link_url", { length: 500 }),
  buttonText: varchar("button_text", { length: 60 }),
  bgColor: varchar("bg_color", { length: 30 }),
  placement: varchar("placement", { length: 30 }).default("home").notNull(),
  categoryId: integer("category_id").references((): AnyPgColumn => itemCategories.id, { onDelete: "set null" }),
  startsOn: date("starts_on"),
  endsOn: date("ends_on"),
  sortOrder: integer("sort_order").default(0).notNull(),
  active: boolean("active").default(true).notNull(),
  ...timestamps(),
});

export const webSectionItems = pgTable("web_section_items", {
  sectionId: integer("section_id")
    .notNull()
    .references((): AnyPgColumn => webSections.id, { onDelete: "cascade" }),
  itemId: integer("item_id")
    .notNull()
    .references((): AnyPgColumn => items.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").default(0).notNull(),
});

/** sql/landing-pages.sql — ল্যান্ডিং পেইজ জেনারেটর (গঠন: lib/landing-shared.ts) */
export const webLandingPages = pgTable("web_landing_pages", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 150 }).notNull(),
  slug: varchar("slug", { length: 120 }).notNull().unique("web_landing_pages_slug_key"),
  draft: jsonb("draft").notNull(),
  live: jsonb("live"),
  active: boolean("active").default(true).notNull(),
  rev: integer("rev").default(1).notNull(),
  views: integer("views").default(0).notNull(),
  orders: integer("orders").default(0).notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  ...timestamps(),
});

/** sql/landing-pages.sql — "আমার লেআউট": নিজের বানানো সেকশন / পুরো পেইজ */
export const webLandingLayouts = pgTable("web_landing_layouts", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  kind: varchar("kind", { length: 10 }).default("section").notNull(),
  data: jsonb("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const authors = pgTable(
  "authors",
  {
    id: serial("id").primaryKey(),
    legacyId: integer("legacy_id"),
    name: varchar("name", { length: 200 }).notNull(),
    nameBn: varchar("name_bn", { length: 200 }),
    bio: text("bio"),
    /** sql/authors-publishers.sql */
    shortName: varchar("short_name", { length: 120 }),
    slug: varchar("slug", { length: 160 }),
    photoUrl: text("photo_url"),
    /** বিকল্প বানান — এক লাইনে একটা */
    altNames: text("alt_names"),
    isPopular: boolean("is_popular").default(false).notNull(),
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
    /** sql/authors-publishers.sql */
    shortName: varchar("short_name", { length: 120 }),
    slug: varchar("slug", { length: 160 }),
    logoUrl: text("logo_url"),
    bio: text("bio"),
    email: varchar("email", { length: 150 }),
    website: varchar("website", { length: 200 }),
    altNames: text("alt_names"),
    isPopular: boolean("is_popular").default(false).notNull(),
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
    /** পুরনো সিস্টেমের আইটেম কোড (যেমন WIL0001) — ইমপোর্টের সময় রাখা হয় */
    legacyCode: varchar("legacy_code", { length: 64 }),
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
    // আইটেম পেইজের বাড়তি ফিল্ড (sql/phase2b-items.sql)
    itemType: varchar("item_type", { length: 10 }).default("product").notNull(),
    priceTiers: jsonb("price_tiers").$type<Record<string, number>>().default({}).notNull(),
    keywords: text("keywords"),
    translatorId: integer("translator_id").references((): AnyPgColumn => authors.id, { onDelete: "restrict" }),
    editorId: integer("editor_id").references((): AnyPgColumn => authors.id, { onDelete: "restrict" }),
    language: varchar("language", { length: 30 }),
    binding: varchar("binding", { length: 30 }),
    pageCount: integer("page_count"),
    country: varchar("country", { length: 50 }),
    pubYear: integer("pub_year"),
    weightGm: integer("weight_gm"),
    description: text("description"),
    samplePdfUrl: text("sample_pdf_url"),
    /** Look inside-এর Google Drive লিংক (sql/look-inside-drive.sql) */
    sampleDriveUrl: varchar("sample_drive_url", { length: 1000 }),
    /** গ্যালারির ছবি (সর্বোচ্চ ৫টি) ও YouTube ভিডিও (sql/item-gallery.sql) */
    gallery: jsonb("gallery").$type<string[]>().notNull().default([]),
    videoUrl: varchar("video_url", { length: 300 }),
    ebook: varchar("ebook", { length: 3 }),
    freeEbook: varchar("free_ebook", { length: 3 }),
    ebookFormat: varchar("ebook_format", { length: 10 }),
    ebookUrl: text("ebook_url"),
    isFeatured: boolean("is_featured").default(false).notNull(),
    isBestseller: boolean("is_bestseller").default(false).notNull(),
    pinNew: boolean("pin_new").default(false).notNull(),
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    pinUntil: date("pin_until"),
    isPackage: boolean("is_package").default(false).notNull(),
    /** ক্যাটাগরিভিত্তিক বাড়তি ফিল্ডের মান — sql/category-fields-web.sql */
    attributes: jsonb("attributes").$type<Record<string, unknown>>().default({}).notNull(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("items_sku_uq").on(t.sku),
    index("items_publication_idx").on(t.publicationId),
    index("items_author_idx").on(t.authorId),
    index("items_category_idx").on(t.categoryId),
    index("items_barcode_idx").on(t.barcode),
    index("items_name_idx").on(t.name),
    index("items_legacy_idx").on(t.legacyId),
    index("items_legacy_code_idx").on(t.legacyCode),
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
    /** ডিফল্ট দামের ক্যাটাগরি (lib/tiers.ts-এর key); খালি = পূর্ণ দাম */
    priceTier: varchar("price_tier", { length: 20 }),
    /** একই মানুষ সাপ্লায়ারও হলে তার সাপ্লায়ার রেকর্ড */
    supplierId: integer("supplier_id").references((): AnyPgColumn => suppliers.id, { onDelete: "set null" }),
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

/* ═══════════════ ধাপ ২: ক্রয়, বিক্রয়, ইনভেন্টরি ═══════════════ */

const money = (name: string) => numeric(name, { precision: 14, scale: 2 }).default("0").notNull();
const qty = (name: string) => numeric(name, { precision: 12, scale: 3 }).notNull();

/**
 * স্টক লেজার — স্টকের একমাত্র উৎস।
 * প্রতিটা ক্রয়, বিক্রয়, রিটার্ন, ট্রান্সফার, অ্যাডজাস্টমেন্ট এখানে +/− লাইন লেখে।
 * বর্তমান স্টক = SUM(qty) (আইটেম ও ওয়্যারহাউস ধরে)।
 */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: serial("id").primaryKey(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    warehouseId: integer("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    qty: qty("qty"),
    unitCost: money("unit_cost"),
    /** sale | sale_return | purchase | purchase_return | transfer | adjust */
    refType: varchar("ref_type", { length: 20 }).notNull(),
    refId: integer("ref_id").notNull(),
    docDate: date("doc_date").notNull(),
    /** কোন বারকোডের কপি (item_variants.barcode / items.barcode) — sql/barcode-stock.sql */
    barcode: varchar("barcode", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("stock_movements_item_wh_idx").on(t.itemId, t.warehouseId),
    index("stock_movements_ref_idx").on(t.refType, t.refId),
    index("stock_movements_wh_idx").on(t.warehouseId),
  ],
);

const docHeader = () => ({
  docDate: date("doc_date").notNull(),
  warehouseId: integer("warehouse_id")
    .notNull()
    .references(() => warehouses.id, { onDelete: "restrict" }),
  note: text("note"),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
});

export const sales = pgTable(
  "sales",
  {
    id: serial("id").primaryKey(),
    legacyNo: varchar("legacy_no", { length: 50 }),
    ...docHeader(),
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "restrict" }),
    subtotal: money("subtotal"),
    discount: money("discount"),
    total: money("total"),
    paid: money("paid"),
    /** ভাউচারে অতিরিক্ত সার্ভিস চার্জ (মোটের সাথে যোগ হয়) */
    serviceCharge: money("service_charge"),
    /** ভাংতি ছাড় — discount-এর ভেতরে ধরা আছে; বিলে আলাদা লাইনে দেখাতে (sql/sale-round.sql) */
    roundOff: money("round_off"),
    paymentMethod: varchar("payment_method", { length: 20 }).default("cash").notNull(),
    /** posted | void */
    status: varchar("status", { length: 10 }).default("posted").notNull(),
    /** শিপিং / প্রাপক (ভিন্ন ঠিকানায় পাঠালে) — sql/sale-shipping.sql; হিসাব কাস্টমারের নামেই */
    shipName: varchar("ship_name", { length: 200 }),
    shipPhone: varchar("ship_phone", { length: 50 }),
    shipAddress: text("ship_address"),
    shipDate: date("ship_date"),
    shipNote: varchar("ship_note", { length: 300 }),
    /** প্রেরক — খালি থাকলে কোম্পানি / শোরুম */
    fromName: varchar("from_name", { length: 200 }),
    fromPhone: varchar("from_phone", { length: 50 }),
    fromAddress: text("from_address"),
    ...timestamps(),
  },
  (t) => [
    index("sales_date_idx").on(t.docDate),
    index("sales_customer_idx").on(t.customerId),
    index("sales_legacy_idx").on(t.legacyNo),
  ],
);

export const saleLines = pgTable(
  "sale_lines",
  {
    id: serial("id").primaryKey(),
    saleId: integer("sale_id")
      .notNull()
      .references(() => sales.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    qty: qty("qty"),
    unitPrice: money("unit_price"),
    discount: money("discount"),
    lineTotal: money("line_total"),
    /** ছাড়ের দামের ক্যাটাগরি (lib/tiers.ts) — খালি = হাতে দেওয়া ছাড় */
    priceTier: varchar("price_tier", { length: 20 }),
    barcode: varchar("barcode", { length: 64 }),
    /** বিক্রির সময়ের ক্রয়মূল্য — লাভ হিসাবের জন্য */
    unitCost: money("unit_cost"),
    /** লাইনের মন্তব্য */
    remarks: varchar("remarks", { length: 200 }),
  },
  (t) => [index("sale_lines_sale_idx").on(t.saleId), index("sale_lines_item_idx").on(t.itemId)],
);

export const saleReturns = pgTable(
  "sale_returns",
  {
    id: serial("id").primaryKey(),
    saleId: integer("sale_id")
      .notNull()
      .references(() => sales.id, { onDelete: "restrict" }),
    ...docHeader(),
    total: money("total"),
    /** নগদ ফেরত; বাকিটা কাস্টমারের বকেয়া থেকে কমে */
    refunded: money("refunded"),
    /** ডেলিভারি/সার্ভিস চার্জ ফেরত (মোটের মধ্যে ধরা) */
    chargeRefund: money("charge_refund"),
    /** নগদ ফেরতের মাধ্যম (খালি = ইনভয়েসের মাধ্যম) */
    refundMethod: varchar("refund_method", { length: 20 }),
    /** কাস্টমার ধরে এক সাথে নেওয়া ফেরতগুলোর দল (প্রথম ফেরতের id) */
    batchId: integer("batch_id"),
    ...timestamps(),
  },
  (t) => [index("sale_returns_sale_idx").on(t.saleId), index("sale_returns_date_idx").on(t.docDate)],
);

export const saleReturnLines = pgTable(
  "sale_return_lines",
  {
    id: serial("id").primaryKey(),
    returnId: integer("return_id")
      .notNull()
      .references(() => saleReturns.id, { onDelete: "cascade" }),
    saleLineId: integer("sale_line_id")
      .notNull()
      .references(() => saleLines.id, { onDelete: "restrict" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    qty: qty("qty"),
    amount: money("amount"),
  },
  (t) => [index("sale_return_lines_return_idx").on(t.returnId), index("sale_return_lines_line_idx").on(t.saleLineId)],
);

/** বিক্রয়ের ড্রাফট (স্টক না থাকলে রেখে দেওয়া ভাউচার) — sql/sale-drafts.sql */
export const saleDrafts = pgTable(
  "sale_drafts",
  {
    id: serial("id").primaryKey(),
    warehouseId: integer("warehouse_id").references(() => warehouses.id, { onDelete: "set null" }),
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
    /** এডিটরের পুরো অবস্থা (হেডার + লাইন) */
    data: jsonb("data").notNull(),
    itemCount: integer("item_count").default(0).notNull(),
    total: numeric("total", { precision: 14, scale: 2 }).default("0").notNull(),
    note: text("note"),
    /** manual | stock | ecommerce | messenger | whatsapp | call | other */
    source: varchar("source", { length: 20 }).default("manual").notNull(),
    /** কাস্টমার না থাকলে যোগাযোগের তথ্য (নাম / মোবাইল / ঠিকানা) */
    contact: varchar("contact", { length: 200 }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [index("sale_drafts_wh_idx").on(t.warehouseId), index("sale_drafts_source_idx").on(t.source)],
);

/** ক্রয়ের চাহিদা তালিকা — সব ওয়্যারহাউস মিলে (sql/orders-drafts.sql) */
export const purchaseRequests = pgTable(
  "purchase_requests",
  {
    id: serial("id").primaryKey(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    qty: numeric("qty", { precision: 12, scale: 3 }).notNull(),
    warehouseId: integer("warehouse_id").references(() => warehouses.id, { onDelete: "set null" }),
    note: varchar("note", { length: 300 }),
    /** open | purchased | cancelled */
    status: varchar("status", { length: 12 }).default("open").notNull(),
    purchaseId: integer("purchase_id").references((): AnyPgColumn => purchases.id, { onDelete: "set null" }),
    requestedBy: integer("requested_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [index("purchase_requests_status_idx").on(t.status), index("purchase_requests_item_idx").on(t.itemId)],
);

export const purchases = pgTable(
  "purchases",
  {
    id: serial("id").primaryKey(),
    legacyNo: varchar("legacy_no", { length: 50 }),
    ...docHeader(),
    supplierId: integer("supplier_id").references(() => suppliers.id, { onDelete: "restrict" }),
    /** সাপ্লায়ারের চালান/ইনভয়েস নম্বর */
    supplierRef: varchar("supplier_ref", { length: 64 }),
    subtotal: money("subtotal"),
    discount: money("discount"),
    total: money("total"),
    paid: money("paid"),
    /** ক্রয়ে অতিরিক্ত ডেলিভারি/পরিবহন/সার্ভিস চার্জ (মোটের সাথে যোগ, দেনা বাড়ে) */
    serviceCharge: money("service_charge"),
    paymentMethod: varchar("payment_method", { length: 20 }).default("cash").notNull(),
    status: varchar("status", { length: 10 }).default("posted").notNull(),
    ...timestamps(),
  },
  (t) => [index("purchases_date_idx").on(t.docDate), index("purchases_supplier_idx").on(t.supplierId)],
);

export const purchaseLines = pgTable(
  "purchase_lines",
  {
    id: serial("id").primaryKey(),
    purchaseId: integer("purchase_id")
      .notNull()
      .references(() => purchases.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    qty: qty("qty"),
    unitPrice: money("unit_price"),
    discount: money("discount"),
    lineTotal: money("line_total"),
    barcode: varchar("barcode", { length: 64 }),
    /** লাইনের মন্তব্য */
    remarks: varchar("remarks", { length: 200 }),
  },
  (t) => [index("purchase_lines_purchase_idx").on(t.purchaseId), index("purchase_lines_item_idx").on(t.itemId)],
);

export const purchaseReturns = pgTable(
  "purchase_returns",
  {
    id: serial("id").primaryKey(),
    purchaseId: integer("purchase_id")
      .notNull()
      .references(() => purchases.id, { onDelete: "restrict" }),
    ...docHeader(),
    total: money("total"),
    /** সাপ্লায়ার থেকে নগদ ফেরত পাওয়া */
    refunded: money("refunded"),
    /** ডেলিভারি/সার্ভিস চার্জ ফেরত (মোটের মধ্যে ধরা) */
    chargeRefund: money("charge_refund"),
    /** নগদ ফেরত পাওয়ার মাধ্যম (খালি = ক্রয়ের মাধ্যম) */
    refundMethod: varchar("refund_method", { length: 20 }),
    /** সাপ্লায়ার ধরে এক সাথে দেওয়া ফেরতগুলোর দল */
    batchId: integer("batch_id"),
    ...timestamps(),
  },
  (t) => [index("purchase_returns_purchase_idx").on(t.purchaseId)],
);

export const purchaseReturnLines = pgTable(
  "purchase_return_lines",
  {
    id: serial("id").primaryKey(),
    returnId: integer("return_id")
      .notNull()
      .references(() => purchaseReturns.id, { onDelete: "cascade" }),
    purchaseLineId: integer("purchase_line_id")
      .notNull()
      .references(() => purchaseLines.id, { onDelete: "restrict" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    qty: qty("qty"),
    amount: money("amount"),
  },
  (t) => [index("purchase_return_lines_return_idx").on(t.returnId)],
);

export const transfers = pgTable(
  "transfers",
  {
    id: serial("id").primaryKey(),
    docDate: date("doc_date").notNull(),
    fromWarehouseId: integer("from_warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    toWarehouseId: integer("to_warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    note: text("note"),
    /** pending (পথে আছে) | received (গৃহীত) | cancelled (বাতিল) */
    status: varchar("status", { length: 12 }).default("received").notNull(),
    receivedDate: date("received_date"),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    receivedBy: integer("received_by").references(() => users.id, { onDelete: "set null" }),
    receiveNote: text("receive_note"),
    /** কোন রিকুইজিশনের জন্য পাঠানো (sql/requisitions.sql) */
    requisitionId: integer("requisition_id").references((): AnyPgColumn => requisitions.id, { onDelete: "set null" }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [index("transfers_date_idx").on(t.docDate), index("transfers_status_idx").on(t.status)],
);

/** রিকুইজিশন (চাহিদাপত্র): এক শাখা আরেক শাখার কাছে বই চায় — sql/requisitions.sql */
export const requisitions = pgTable(
  "requisitions",
  {
    id: serial("id").primaryKey(),
    docDate: date("doc_date").notNull(),
    /** যে শাখা চাইছে */
    reqWarehouseId: integer("req_warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    /** যার কাছে চাওয়া হচ্ছে */
    supplyWarehouseId: integer("supply_warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    neededBy: date("needed_by"),
    /** normal | urgent */
    priority: varchar("priority", { length: 10 }).default("normal").notNull(),
    note: text("note"),
    /** open | rejected | cancelled | closed — পাঠানো/গৃহীত অংশ ট্রান্সফার থেকে হিসাব হয় */
    status: varchar("status", { length: 12 }).default("open").notNull(),
    decidedBy: integer("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decideNote: text("decide_note"),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [index("requisitions_date_idx").on(t.docDate), index("requisitions_status_idx").on(t.status)],
);

export const requisitionLines = pgTable(
  "requisition_lines",
  {
    id: serial("id").primaryKey(),
    requisitionId: integer("requisition_id")
      .notNull()
      .references(() => requisitions.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    qty: numeric("qty", { precision: 12, scale: 3 }).notNull(),
    note: varchar("note", { length: 200 }),
  },
  (t) => [index("requisition_lines_req_idx").on(t.requisitionId)],
);

export const transferLines = pgTable(
  "transfer_lines",
  {
    id: serial("id").primaryKey(),
    transferId: integer("transfer_id")
      .notNull()
      .references(() => transfers.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    qty: qty("qty"),
    /** good | damaged */
    condition: varchar("condition", { length: 10 }).default("good").notNull(),
    /** ট্রান্সফারের সময়ের মুদ্রিত মূল্য ও ক্রয়মূল্য (মোট দেখানোর জন্য) */
    salePrice: money("sale_price"),
    unitCost: money("unit_cost"),
    /** গ্রহণের সময় কত পাওয়া গেছে (null = এখনো গ্রহণ হয়নি) */
    receivedQty: numeric("received_qty", { precision: 12, scale: 3 }),
    barcode: varchar("barcode", { length: 64 }),
  },
  (t) => [index("transfer_lines_transfer_idx").on(t.transferId)],
);

/** ওপেনিং স্টক, স্টক গণনার পর সমন্বয়, নষ্ট/হারানো মাল */
export const stockAdjustments = pgTable(
  "stock_adjustments",
  {
    id: serial("id").primaryKey(),
    ...docHeader(),
    /** opening = ওপেনিং স্টক (মূলধনে), adjust = সাধারণ সমন্বয় (লাভ/ক্ষতিতে) */
    kind: varchar("kind", { length: 10 }).default("adjust").notNull(),
    ...timestamps(),
  },
  (t) => [index("stock_adjustments_date_idx").on(t.docDate)],
);

export const stockAdjustmentLines = pgTable(
  "stock_adjustment_lines",
  {
    id: serial("id").primaryKey(),
    adjustmentId: integer("adjustment_id")
      .notNull()
      .references(() => stockAdjustments.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    /** + মানে স্টক বাড়বে, − মানে কমবে */
    qty: qty("qty"),
    unitCost: money("unit_cost"),
    barcode: varchar("barcode", { length: 64 }),
  },
  (t) => [index("stock_adjustment_lines_adj_idx").on(t.adjustmentId)],
);

/* ═══════════════ আইটেম পেইজের সংযুক্ত টেবিল ═══════════════ */

export const itemVariants = pgTable(
  "item_variants",
  {
    id: serial("id").primaryKey(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    barcode: varchar("barcode", { length: 64 }).notNull(),
    description: varchar("description", { length: 200 }),
    price: numeric("price", { precision: 14, scale: 2 }).default("0").notNull(),
    tiers: jsonb("tiers").$type<Record<string, number>>().default({}).notNull(),
    launchDate: date("launch_date"),
    /** LIVE | PRE-ORDER | UPCOMING (প্রকাশিতব্য) | STOCK-OUT | CLOSED */
    status: varchar("status", { length: 12 }).default("LIVE").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("item_variants_barcode_uq").on(t.barcode), index("item_variants_item_idx").on(t.itemId)],
);

export const itemExtraCategories = pgTable(
  "item_extra_categories",
  {
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    categoryId: integer("category_id")
      .notNull()
      .references(() => itemCategories.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.categoryId] })],
);

/** দ্বিতীয়, তৃতীয়… লেখক/অনুবাদক/সম্পাদক/প্রকাশনী (sql/item-people.sql); প্রথমজন items-এর ঘরে */
export const itemPeople = pgTable(
  "item_people",
  {
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 12 }).notNull(),
    personId: integer("person_id").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.role, t.personId] })],
);

export const itemTags = pgTable(
  "item_tags",
  {
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    tag: varchar("tag", { length: 150 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.tag] }), index("item_tags_tag_idx").on(t.tag)],
);

export const itemCompanies = pgTable(
  "item_companies",
  {
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    companyId: integer("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.companyId] })],
);

export const itemReorderLevels = pgTable(
  "item_reorder_levels",
  {
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    warehouseId: integer("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    level: integer("level").notNull(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.warehouseId] })],
);

export const packageComponents = pgTable(
  "package_components",
  {
    packageId: integer("package_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    componentId: integer("component_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    qty: numeric("qty", { precision: 12, scale: 3 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.packageId, t.componentId] })],
);

/* ═══════════════ ধাপ ৩: হিসাব (sql/phase3.sql) ═══════════════ */

export const accounts = pgTable(
  "accounts",
  {
    id: serial("id").primaryKey(),
    code: varchar("code", { length: 20 }).notNull(),
    name: varchar("name", { length: 150 }).notNull(),
    nameBn: varchar("name_bn", { length: 150 }),
    /** asset | liability | equity | income | expense */
    type: varchar("type", { length: 10 }).notNull(),
    /** নগদ/ব্যাংক/মোবাইল ব্যাংকিং — টাকা আসা-যাওয়ার হিসাব */
    isCash: boolean("is_cash").default(false).notNull(),
    /** সিস্টেমের নির্দিষ্ট খাত (cash, ar, ap, sales…) — অ্যাপে বদলানো যায় না */
    sysKey: varchar("sys_key", { length: 20 }),
    active: boolean("active").default(true).notNull(),
    ...timestamps(),
  },
  (t) => [uniqueIndex("accounts_code_uq").on(t.code), uniqueIndex("accounts_sys_key_uq").on(t.sysKey)],
);

export const journalEntries = pgTable(
  "journal_entries",
  {
    id: serial("id").primaryKey(),
    docDate: date("doc_date").notNull(),
    refType: varchar("ref_type", { length: 30 }).notNull(),
    refId: integer("ref_id").notNull(),
    memo: text("memo"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("journal_entries_ref_idx").on(t.refType, t.refId), index("journal_entries_date_idx").on(t.docDate)],
);

export const journalLines = pgTable(
  "journal_lines",
  {
    id: serial("id").primaryKey(),
    entryId: integer("entry_id")
      .notNull()
      .references(() => journalEntries.id, { onDelete: "cascade" }),
    accountId: integer("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    debit: numeric("debit", { precision: 14, scale: 2 }).default("0").notNull(),
    credit: numeric("credit", { precision: 14, scale: 2 }).default("0").notNull(),
    partyType: varchar("party_type", { length: 10 }),
    partyId: integer("party_id"),
  },
  (t) => [
    index("journal_lines_entry_idx").on(t.entryId),
    index("journal_lines_account_idx").on(t.accountId),
    index("journal_lines_party_idx").on(t.partyType, t.partyId),
  ],
);

export const vouchers = pgTable(
  "vouchers",
  {
    id: serial("id").primaryKey(),
    docDate: date("doc_date").notNull(),
    /** receive | payment | expense | income | transfer | writeoff | loan_take | loan_repay | loan_give | loan_collect | refund_customer | refund_supplier */
    kind: varchar("kind", { length: 20 }).notNull(),
    /** টাকা কোন নগদ/ব্যাংক হিসাবে এল/গেল (ট্রান্সফারে: যেখান থেকে) */
    accountId: integer("account_id").references(() => accounts.id, { onDelete: "restrict" }),
    /** খরচ/আয়/ঋণের খাত, অথবা ট্রান্সফারে যেখানে */
    counterAccountId: integer("counter_account_id").references(() => accounts.id, { onDelete: "restrict" }),
    partyType: varchar("party_type", { length: 10 }),
    partyId: integer("party_id"),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    note: text("note"),
    status: varchar("status", { length: 10 }).default("posted").notNull(),
    /** কিস্তি আদায় হলে কোন কিস্তির */
    installmentDueId: integer("installment_due_id").references((): AnyPgColumn => installmentDues.id, { onDelete: "set null" }),
    /** কমিশন ভাউচার কোন পরিশোধের সাথে দেওয়া (sql/supplier-commission.sql) */
    linkedId: integer("linked_id").references((): AnyPgColumn => vouchers.id, { onDelete: "set null" }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [index("vouchers_date_idx").on(t.docDate), index("vouchers_kind_idx").on(t.kind), index("vouchers_party_idx").on(t.partyType, t.partyId)],
);

/* ═══════════════ ধাপ ৩খ (sql/phase3b.sql) ═══════════════ */

export const manualJournals = pgTable(
  "manual_journals",
  {
    id: serial("id").primaryKey(),
    docDate: date("doc_date").notNull(),
    memo: text("memo"),
    status: varchar("status", { length: 10 }).default("posted").notNull(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [index("manual_journals_date_idx").on(t.docDate)],
);

export const manualJournalLines = pgTable(
  "manual_journal_lines",
  {
    id: serial("id").primaryKey(),
    journalId: integer("journal_id")
      .notNull()
      .references(() => manualJournals.id, { onDelete: "cascade" }),
    accountId: integer("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    debit: numeric("debit", { precision: 14, scale: 2 }).default("0").notNull(),
    credit: numeric("credit", { precision: 14, scale: 2 }).default("0").notNull(),
    partyType: varchar("party_type", { length: 10 }),
    partyId: integer("party_id"),
    note: varchar("note", { length: 300 }),
  },
  (t) => [index("manual_journal_lines_journal_idx").on(t.journalId)],
);

export const installmentPlans = pgTable(
  "installment_plans",
  {
    id: serial("id").primaryKey(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    saleId: integer("sale_id").references(() => sales.id, { onDelete: "set null" }),
    total: numeric("total", { precision: 14, scale: 2 }).notNull(),
    count: integer("count").notNull(),
    firstDue: date("first_due").notNull(),
    /** monthly | weekly */
    interval: varchar("interval", { length: 10 }).default("monthly").notNull(),
    note: text("note"),
    /** active | closed */
    status: varchar("status", { length: 10 }).default("active").notNull(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [index("installment_plans_customer_idx").on(t.customerId)],
);

export const installmentDues = pgTable(
  "installment_dues",
  {
    id: serial("id").primaryKey(),
    planId: integer("plan_id")
      .notNull()
      .references(() => installmentPlans.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    dueDate: date("due_date").notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  },
  (t) => [index("installment_dues_plan_idx").on(t.planId), index("installment_dues_date_idx").on(t.dueDate)],
);

/* ═══════════════ ড্যাশবোর্ড (sql/dashboard.sql) ═══════════════ */

/** মাসিক বিক্রয় টার্গেট — warehouse_id না থাকলে সব শাখা মিলে */
export const salesTargets = pgTable("sales_targets", {
  id: serial("id").primaryKey(),
  month: date("month").notNull(),
  warehouseId: integer("warehouse_id").references(() => warehouses.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/* ═══════════════ বই প্রোডাকশন (sql/production.sql) ═══════════════ */

const createdOnly = () => ({
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const productionOrders = pgTable(
  "production_orders",
  {
    id: serial("id").primaryKey(),
    docDate: date("doc_date").notNull(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    barcode: varchar("barcode", { length: 64 }),
    /** মুদ্রণ, যেমন "২য় মুদ্রণ" */
    edition: varchar("edition", { length: 60 }),
    pageCount: integer("page_count").default(0).notNull(),
    /** এক ফর্মায় কয় পৃষ্ঠা (১টা কাগজ = ১ ফর্মা) */
    formaPages: integer("forma_pages").default(16).notNull(),
    innerQty: integer("inner_qty").default(0).notNull(),
    coverQty: integer("cover_qty").default(0).notNull(),
    note: text("note"),
    /** running | done | cancelled */
    status: varchar("status", { length: 12 }).default("running").notNull(),
    version: integer("version").default(1).notNull(),
    /** থাকলে ক্লায়েন্টের কাজ (sql/production-3.sql) */
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 200 }),
    quoteId: integer("quote_id").references((): AnyPgColumn => productionQuotes.id, { onDelete: "set null" }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [index("production_orders_item_idx").on(t.itemId), index("production_orders_date_idx").on(t.docDate)],
);

export const productionSteps = pgTable(
  "production_steps",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => productionOrders.id, { onDelete: "cascade" }),
    /** inner | cover | final */
    lane: varchar("lane", { length: 6 }).notNull(),
    seq: integer("seq").notNull(),
    /** plate | print | work | bind */
    kind: varchar("kind", { length: 6 }).notNull(),
    name: varchar("name", { length: 60 }).notNull(),
    /** প্লেট আগে থেকেই বানানো আছে (sql/production-2.sql) */
    ready: boolean("ready").default(false).notNull(),
  },
  (t) => [index("production_steps_order_idx").on(t.orderId)],
);

export const productionJobs = pgTable(
  "production_jobs",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => productionOrders.id, { onDelete: "restrict" }),
    stepId: integer("step_id")
      .notNull()
      .references(() => productionSteps.id, { onDelete: "restrict" }),
    docDate: date("doc_date").notNull(),
    supplierId: integer("supplier_id").references(() => suppliers.id, { onDelete: "restrict" }),
    qty: integer("qty").notNull(),
    note: text("note"),
    ...createdOnly(),
  },
  (t) => [index("production_jobs_order_idx").on(t.orderId)],
);

export const productionReceipts = pgTable(
  "production_receipts",
  {
    id: serial("id").primaryKey(),
    jobId: integer("job_id")
      .notNull()
      .references(() => productionJobs.id, { onDelete: "cascade" }),
    docDate: date("doc_date").notNull(),
    good: integer("good").default(0).notNull(),
    waste: integer("waste").default(0).notNull(),
    ...createdOnly(),
  },
  (t) => [index("production_receipts_job_idx").on(t.jobId)],
);

export const productionCosts = pgTable(
  "production_costs",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => productionOrders.id, { onDelete: "restrict" }),
    stepId: integer("step_id")
      .notNull()
      .references(() => productionSteps.id, { onDelete: "restrict" }),
    jobId: integer("job_id").references(() => productionJobs.id, { onDelete: "cascade" }),
    /** work | paper | other */
    kind: varchar("kind", { length: 6 }).default("work").notNull(),
    docDate: date("doc_date").notNull(),
    supplierId: integer("supplier_id").references(() => suppliers.id, { onDelete: "restrict" }),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    /** due = বাকি, stock = গুদামের কাগজ, নাহলে cash | bkash | … | acc:<id> */
    method: varchar("method", { length: 20 }).default("due").notNull(),
    stockItemId: integer("stock_item_id").references(() => items.id, { onDelete: "restrict" }),
    stockQty: numeric("stock_qty", { precision: 14, scale: 3 }),
    note: text("note"),
    ...createdOnly(),
  },
  (t) => [index("production_costs_order_idx").on(t.orderId), index("production_costs_supplier_idx").on(t.supplierId)],
);

export const productionDeliveries = pgTable(
  "production_deliveries",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => productionOrders.id, { onDelete: "restrict" }),
    docDate: date("doc_date").notNull(),
    warehouseId: integer("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    qty: integer("qty").notNull(),
    unitCost: numeric("unit_cost", { precision: 14, scale: 2 }).notNull(),
    /** ক্লায়েন্টের কাজ হলে তার বিল */
    saleId: integer("sale_id").references(() => sales.id, { onDelete: "restrict" }),
    note: text("note"),
    ...createdOnly(),
  },
  (t) => [index("production_deliveries_order_idx").on(t.orderId)],
);

export const productionMoves = pgTable(
  "production_moves",
  {
    id: serial("id").primaryKey(),
    /** carry = অন্য অর্ডারে | loss = নষ্ট/বাদ | diff = বন্ধের সময় অবশিষ্ট খরচ | open = আগের মজুদ */
    kind: varchar("kind", { length: 6 }).notNull(),
    orderId: integer("order_id")
      .notNull()
      .references(() => productionOrders.id, { onDelete: "restrict" }),
    stepId: integer("step_id").references(() => productionSteps.id, { onDelete: "restrict" }),
    toOrderId: integer("to_order_id").references(() => productionOrders.id, { onDelete: "restrict" }),
    toStepId: integer("to_step_id").references(() => productionSteps.id, { onDelete: "restrict" }),
    docDate: date("doc_date").notNull(),
    qty: integer("qty").default(0).notNull(),
    value: numeric("value", { precision: 14, scale: 2 }).default("0").notNull(),
    note: text("note"),
    ...createdOnly(),
  },
  (t) => [index("production_moves_order_idx").on(t.orderId), index("production_moves_to_idx").on(t.toOrderId)],
);

/** আগাম খরচের হিসাব ও কোটেশন (sql/production-3.sql) */
export const productionQuotes = pgTable(
  "production_quotes",
  {
    id: serial("id").primaryKey(),
    docDate: date("doc_date").notNull(),
    /** client | own */
    kind: varchar("kind", { length: 6 }).default("client").notNull(),
    /** book | flat */
    shape: varchar("shape", { length: 4 }).default("book").notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    spec: text("spec"),
    itemId: integer("item_id").references(() => items.id, { onDelete: "restrict" }),
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "restrict" }),
    customerName: varchar("customer_name", { length: 200 }),
    customerPhone: varchar("customer_phone", { length: 50 }),
    qty: integer("qty").notNull(),
    pages: integer("pages").default(0).notNull(),
    formaPages: integer("forma_pages").default(16).notNull(),
    lines: jsonb("lines").$type<unknown[]>().default([]).notNull(),
    opts: jsonb("opts").$type<Record<string, unknown>>().default({}).notNull(),
    costTotal: numeric("cost_total", { precision: 14, scale: 2 }).default("0").notNull(),
    priceTotal: numeric("price_total", { precision: 14, scale: 2 }).default("0").notNull(),
    /** open | accepted | lost */
    status: varchar("status", { length: 8 }).default("open").notNull(),
    orderId: integer("order_id").references((): AnyPgColumn => productionOrders.id, { onDelete: "set null" }),
    note: text("note"),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [index("production_quotes_date_idx").on(t.docDate)],
);

export const productionRateSets = pgTable(
  "production_rate_sets",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 80 }).notNull(),
    shape: varchar("shape", { length: 4 }).default("book").notNull(),
    formaPages: integer("forma_pages").default(16).notNull(),
    lines: jsonb("lines").$type<unknown[]>().default([]).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("production_rate_sets_name_uq").on(t.name)],
);

/** দরের আইটেম: কাগজ, ছাপা, লেমিনেশন, বাঁধাই… (sql/production-4.sql) */
export const productionRates = pgTable("production_rates", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 60 }).notNull(),
  /** plate | paper | print | work | bind | other */
  step: varchar("step", { length: 6 }).notNull(),
  /** any | inner | cover */
  place: varchar("place", { length: 6 }).default("any").notNull(),
  /** once | copy | k | forma | formak | ream */
  basis: varchar("basis", { length: 6 }).default("copy").notNull(),
  rate: numeric("rate", { precision: 14, scale: 4 }).default("0").notNull(),
  per: numeric("per", { precision: 10, scale: 4 }).default("0").notNull(),
  waste: numeric("waste", { precision: 7, scale: 4 }).default("0").notNull(),
  /** কাগজের শিট, ইঞ্চিতে (sql/production-5.sql) */
  sheet: varchar("sheet", { length: 9 }).default("23x36").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
