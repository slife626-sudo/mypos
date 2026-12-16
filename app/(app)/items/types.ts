import type { FieldDef } from "@/lib/category-fields-shared";

/** আইটেম এডিটরের ডেটা (সার্ভার ↔ ক্লায়েন্ট) */
export type VariantData = {
  barcode: string;
  description: string;
  price: number;
  tiers: Record<string, number>;
  launchDate: string;
  status: "LIVE" | "PRE-ORDER" | "UPCOMING" | "STOCK-OUT" | "CLOSED";
};

export type PkgLine = { id: number; sku: string; name: string; publisher: string; price: number; qty: number };

export type ItemFormData = {
  id: number | null;
  name: string;
  sku: string;
  mainCategory: string;
  itemType: "product" | "service";
  unit: string;
  salePrice: string;
  tiers: Record<string, number>;
  extraCategories: string[];
  tags: string[];
  author: string;
  publisher: string;
  translator: string;
  editor: string;
  /** দ্বিতীয় থেকে বাকি লেখক/অনুবাদক/সম্পাদক/প্রকাশনী */
  moreAuthors: string[];
  moreTranslators: string[];
  moreEditors: string[];
  morePublishers: string[];
  language: string;
  binding: string;
  pageCount: string;
  country: string;
  pubYear: string;
  weightGm: string;
  samplePdfUrl: string | null;
  sampleDriveUrl: string;
  gallery: string[];
  videoUrl: string;
  description: string;
  ebook: string;
  freeEbook: string;
  ebookFormat: string;
  ebookUrl: string | null;
  imageUrl: string | null;
  isEcommerce: boolean;
  pinNew: boolean;
  pinUntil: string;
  isFeatured: boolean;
  isBestseller: boolean;
  isPackage: boolean;
  packageItems: PkgLine[];
  companyIds: number[];
  reorderDefault: string;
  reorderWh: Record<string, string>;
  variants: VariantData[];
  /** ক্যাটাগরিভিত্তিক বাড়তি ফিল্ডের মান */
  attributes: Record<string, unknown>;
};

export type ItemFormOptions = {
  categories: string[];
  persons: string[];
  publishers: string[];
  companies: { id: number; name: string }[];
  warehouses: { id: number; name: string }[];
  /** ক্যাটাগরির পথ → কোন বিল্ট-ইন ফিল্ড + কোন বাড়তি ফিল্ড */
  catConfigs: Record<string, { builtin: string[]; fields: FieldDef[] }>;
};

export type SaveResult = { error: string } | { ok: true; id: number; sku: string; created: boolean } | null;

export const UNITS = ["pcs", "set", "kg", "gm", "ream", "sheet"] as const;
export const LANGUAGES = ["আরবী-বাংলা", "বাংলা", "আরবী", "ইংরেজি", "উর্দু"];
export const BINDINGS = ["হার্ডকভার", "পেপারব্যাক", "বোর্ড বাঁধাই"];
export const COUNTRIES = ["বাংলাদেশ", "ভারত", "পাকিস্তান", "সৌদি আরব", "লেবানন", "মিশর"];
export const STATUSES = ["LIVE", "PRE-ORDER", "UPCOMING", "STOCK-OUT", "CLOSED"] as const;
/** ড্রপডাউনে দেখানোর নাম */
export const STATUS_LABEL: Record<string, string> = { LIVE: "LIVE", "PRE-ORDER": "PRE-ORDER", UPCOMING: "UPCOMING (প্রকাশিতব্য)", "STOCK-OUT": "STOCK-OUT", CLOSED: "CLOSED" };
