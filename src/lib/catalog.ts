/** লেখক ও প্রকাশনী — একই ধাঁচের দুটো তালিকা (route: /catalog/authors, /catalog/publications) */
export type CatKind = "authors" | "publications";

export const CAT: Record<
  CatKind,
  {
    title: { bn: string; en: string };
    one: { bn: string; en: string };
    photo: "photo_url" | "logo_url";
    photoLabel: { bn: string; en: string };
    color: string;
    itemsParam: string;
  }
> = {
  authors: {
    title: { bn: "লেখক", en: "Authors" },
    one: { bn: "লেখক", en: "Author" },
    photo: "photo_url",
    photoLabel: { bn: "ছবি", en: "Photo" },
    color: "#7c3aed",
    itemsParam: "author_id",
  },
  publications: {
    title: { bn: "প্রকাশনী", en: "Publications" },
    one: { bn: "প্রকাশনী", en: "Publication" },
    photo: "logo_url",
    photoLabel: { bn: "লোগো", en: "Logo" },
    color: "#0d9488",
    itemsParam: "publisher_id",
  },
};

export const isCatKind = (k: string): k is CatKind => k === "authors" || k === "publications";

/** ইংরেজি নাম থেকে slug (বাংলা অক্ষর বাদ পড়ে) */
export const toSlug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 150);

/** ডুপ্লিকেট খোঁজার জন্য নাম সাধারণ রূপে (SQL-এও একই নিয়ম) */
export const NORM_SQL = (col: string) => `regexp_replace(lower(${col}), '[[:space:][:punct:]]+', '', 'g')`;

export type CatRow = {
  id: number;
  name: string;
  name_bn: string | null;
  short_name: string | null;
  slug: string | null;
  img: string | null;
  bio_len: number;
  alt_names: string | null;
  is_popular: boolean;
  active: boolean;
  books: number;
  as_translator: number;
  as_editor: number;
  dup: number;
};
