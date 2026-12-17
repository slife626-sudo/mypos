import { backupResponse } from "@/lib/backup";
import { keyOk, patchState } from "@/lib/backup/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Google Apps Script এখান থেকে ব্যাকআপ নেয়। চাবি থাকে Authorization হেডারে, ঠিকানায় নয় (ঠিকানা লগে থেকে যায়) */
export async function GET(req: Request) {
  if (!(await keyOk(req))) return new Response("Bad key", { status: 401 });
  try {
    return (await backupResponse()).res;
  } catch (e) {
    console.error("backup drive", e);
    return new Response("Backup failed", { status: 500 });
  }
}

/** Drive-এ সেভ হওয়ার পর স্ক্রিপ্ট জানায়, তাই ERP-তে "জমা হয়েছে" মানে সত্যিই জমা হয়েছে */
export async function POST(req: Request) {
  if (!(await keyOk(req))) return new Response("Bad key", { status: 401 });
  const b = (await req.json().catch(() => null)) as { bytes?: unknown } | null;
  const bytes = Number(b?.bytes);
  if (!Number.isFinite(bytes) || bytes <= 0) return new Response("Bad request", { status: 400 });
  await patchState({ drive: { at: new Date().toISOString(), bytes } });
  return new Response("ok");
}
