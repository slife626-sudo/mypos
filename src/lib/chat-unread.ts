import { revalidateTag, unstable_cache } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { chatReady } from "./chat";

/**
 * সব পাতার চ্যাট আইকন কিছুক্ষণ পর পর এটা দেখে। ফলটা জমা (cache) থাকে, মেসেজ এলে বা চ্যাট খুললে তবেই
 * ডাটাবেস থেকে নতুন করে আসে। তাই আইকনের জন্য Neon অকারণে জেগে থাকে না।
 */
const TAG = "chat-unread";
export const unreadChanged = () => revalidateTag(TAG);

/** n: না-পড়া মেসেজ, last: কাস্টমারের শেষ মেসেজের নম্বর (বাড়লে শব্দ হয়) */
export const unread = unstable_cache(
  async (): Promise<{ n: number; last: number }> => {
    if (!(await chatReady())) return { n: 0, last: 0 };
    const r = await db.execute(sql`select (select coalesce(sum(unread), 0)::int from chats) as n,
      coalesce((select id from chat_messages where dir = 'in' order by id desc limit 1), 0)::float as last`);
    const x = r.rows[0] as { n: number; last: number };
    return { n: Number(x.n), last: Number(x.last) };
  },
  [TAG],
  { tags: [TAG], revalidate: 3600 },
);

/** শুধু সংখ্যা দেখানোর জন্য, তাই এক ঘণ্টা পুরোনো অনুমতি চলে। চ্যাটের লেখা কখনো এখান দিয়ে যায় না */
export const mayChat = unstable_cache(
  async (uid: number): Promise<boolean> => {
    const r = await db.execute(sql`select 1 from users u where u.id = ${uid} and u.active and (u.is_superadmin or exists (
      select 1 from user_roles ur join role_functions rf on rf.role_id = ur.role_id where ur.user_id = u.id and rf.function_code = 'chat.use'))`);
    return r.rows.length > 0;
  },
  ["chat-may"],
  { revalidate: 3600 },
);
