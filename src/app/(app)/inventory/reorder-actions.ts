"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { itemReorderLevels } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canUseWarehouse } from "@/lib/docs";

/**
 * স্টক পেইজ থেকে শাখাভিত্তিক রিঅর্ডার লেভেল সেভ।
 * ঘরের নাম: rl:<itemId>:<warehouseId>, সাথে data-orig-এর মান o:<itemId>:<warehouseId>।
 * শুধু বদলানো ঘরগুলো লেখা হয়; খালি করলে ওই শাখার লেভেল মুছে যায় (আইটেমের সাধারণ লেভেল প্রযোজ্য)।
 * আইটেম এডিট পেইজও একই টেবিল থেকে পড়ে, তাই সেখানেও সাথে সাথে দেখাবে।
 */
export async function saveReorderLevels(fd: FormData) {
  const user = await requireUser();
  if (!user.perms.has("items.edit") && !user.perms.has("inventory.adjust")) redirect("/inventory?rl=denied");
  const back = String(fd.get("back") ?? "/inventory");
  const safeBack = back.startsWith("/inventory") ? back : "/inventory";

  const changes: { itemId: number; whId: number; level: number | null }[] = [];
  let bad = 0;
  for (const [k, v] of fd.entries()) {
    const m = /^rl:(\d+):(\d+)$/.exec(k);
    if (!m) continue;
    const raw = String(v).trim();
    const orig = String(fd.get(`o:${m[1]}:${m[2]}`) ?? "").trim();
    if (raw === orig) continue;
    let level: number | null = null;
    if (raw !== "") {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000) {
        bad++;
        continue;
      }
      level = n;
    }
    changes.push({ itemId: Number(m[1]), whId: Number(m[2]), level });
  }
  if (changes.length > 2000) redirect(`${safeBack}${safeBack.includes("?") ? "&" : "?"}rl=too_many`);

  // শুধু নিজের শাখাগুলোতে
  const allowed = new Map<number, boolean>();
  for (const w of new Set(changes.map((c) => c.whId))) allowed.set(w, await canUseWarehouse(user, w));
  const ok = changes.filter((c) => allowed.get(c.whId));

  for (const c of ok) {
    if (c.level === null) {
      await db.delete(itemReorderLevels).where(and(eq(itemReorderLevels.itemId, c.itemId), eq(itemReorderLevels.warehouseId, c.whId)));
    } else {
      await db
        .insert(itemReorderLevels)
        .values({ itemId: c.itemId, warehouseId: c.whId, level: c.level })
        .onConflictDoUpdate({ target: [itemReorderLevels.itemId, itemReorderLevels.warehouseId], set: { level: c.level } });
    }
  }
  revalidatePath("/inventory");
  const sep = safeBack.includes("?") ? "&" : "?";
  redirect(`${safeBack}${sep}rl=${ok.length}${bad ? `&rlbad=${bad}` : ""}`);
}
