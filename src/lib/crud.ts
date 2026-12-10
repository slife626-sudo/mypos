import { asc } from "drizzle-orm";
import { db } from "@/db";
import { getResource, type Resource } from "./resources";
import { tr, type Lang } from "./i18n-core";

export type Option = { id: number; name: string };

/** select ফিল্ডগুলোর অপশন (id → name) লোড করে */
export async function loadRefOptions(res: Resource): Promise<Record<string, Option[]>> {
  const out: Record<string, Option[]> = {};
  await Promise.all(
    res.fields
      .filter((f) => f.type === "select" && f.ref)
      .map(async (f) => {
        const ref = getResource(f.ref!)!;
        const rows = await db
          .select({ id: ref.table.id, name: ref.table.name })
          .from(ref.table)
          .orderBy(asc(ref.table.name));
        out[f.name] = rows as Option[];
      }),
  );
  return out;
}

/** LIKE সার্চে %, _ অক্ষর যাতে wildcard না হয় */
export const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);

const MONEY_RE = /^-?\d{1,12}(\.\d{1,2})?$/;

/** ফর্ম থেকে DB-তে বসানোর মতো মান বানায়; ভুল থাকলে error বার্তা ফেরত দেয় */
export type FieldError = { kind: "required" | "invalidNumber"; field: string };

export function parseResourceForm(
  res: Resource,
  fd: FormData,
): { values: Record<string, unknown> } | { error: FieldError } {
  const values: Record<string, unknown> = {};
  for (const f of res.fields) {
    const required = (): { error: FieldError } => ({ error: { kind: "required", field: f.name } });
    const invalid = (): { error: FieldError } => ({ error: { kind: "invalidNumber", field: f.name } });
    const raw = fd.get(f.name);
    const str = typeof raw === "string" ? raw.trim() : "";

    switch (f.type) {
      case "checkbox":
        values[f.name] = raw === "on";
        break;
      case "enum": {
        if (!f.options?.some((o) => o.value === str)) return required();
        values[f.name] = str;
        break;
      }
      case "select": {
        if (!str) {
          if (f.required) return required();
          values[f.name] = null;
        } else {
          const n = Number(str);
          if (!Number.isInteger(n) || n <= 0) return invalid();
          values[f.name] = n;
        }
        break;
      }
      case "int": {
        const n = str === "" ? 0 : Number(str);
        if (!Number.isInteger(n)) return invalid();
        values[f.name] = n;
        break;
      }
      case "money": {
        const v = str.replace(/,/g, "") || "0";
        if (!MONEY_RE.test(v)) return invalid();
        values[f.name] = v;
        break;
      }
      case "image": {
        // আপলোড করা ছবির লিংক — শুধু https লিংক রাখা হয়
        values[f.name] = /^https:\/\//i.test(str) ? str.slice(0, f.maxLength ?? 1000) : null;
        break;
      }
      default: {
        if (!str) {
          if (f.required) return required();
          values[f.name] = null;
        } else {
          values[f.name] = f.maxLength ? str.slice(0, f.maxLength) : str;
        }
      }
    }
  }
  return { values };
}

/** Postgres এরর কোড → বার্তার কী */
export function pgErrorKind(e: unknown): "duplicate" | "inUse" | null {
  // ড্রাইভার ভেদে আসল ডাটাবেস-এরর কয়েক স্তর ভেতরে থাকে (DrizzleQueryError → NeonDbError …)
  let cur: unknown = e;
  for (let i = 0; i < 5 && cur; i++) {
    const x = cur as { code?: string; message?: string; cause?: unknown };
    if (x.code === "23505" || /duplicate key value/i.test(x.message ?? "")) return "duplicate";
    if (x.code === "23503" || /violates foreign key constraint/i.test(x.message ?? "")) return "inUse";
    cur = x.cause;
  }
  return null;
}

/** URL-এর err/f কোড থেকে পড়ার মতো বার্তা (মুক্ত টেক্সট URL দিয়ে আসে না) */
export function errorText(
  err: string | undefined,
  field: string | undefined,
  res: Resource | null,
  lang: Lang,
  t: (k: "required" | "invalidNumber" | "duplicate" | "inUse" | "selfParent") => string,
): string | undefined {
  if (!err) return undefined;
  const f = res?.fields.find((x) => x.name === field);
  const label = f ? tr(f.label, lang) : "";
  switch (err) {
    case "required":
      return `${label} ${t("required")}`;
    case "invalidNumber":
      return `${label}: ${t("invalidNumber")}`;
    case "duplicate":
    case "inUse":
    case "selfParent":
      return t(err);
    default:
      return undefined;
  }
}
