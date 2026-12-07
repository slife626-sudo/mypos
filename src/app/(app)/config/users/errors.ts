import type { DictKey } from "@/lib/i18n";

const KEYS = ["duplicate", "passwordShort", "cannotSelf", "onlySuper", "invalidUsername", "inUse"] as const;

/** ইউজার/রোল পেইজের ?err= কোড → বার্তা */
export function formError(err: string | undefined, f: string | undefined, t: (k: DictKey) => string) {
  if (!err) return undefined;
  if (err === "required") {
    const label = f === "fullName" ? t("fullName") : f === "name" ? t("role") : f ?? "";
    return `${label} ${t("required")}`;
  }
  return (KEYS as readonly string[]).includes(err) ? t(err as DictKey) : undefined;
}
