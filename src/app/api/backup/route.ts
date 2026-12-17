import { getCurrentUser } from "@/lib/auth";
import { backupResponse } from "@/lib/backup";
import { patchState } from "@/lib/backup/state";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** হাতে ব্যাকআপ নামানো — শুধু সুপার-অ্যাডমিন */
export async function GET() {
  const u = await getCurrentUser();
  if (!u?.isSuperadmin) return new Response("Not allowed", { status: 403 });
  try {
    const { res, bytes } = await backupResponse();
    await patchState({ hand: { at: new Date().toISOString(), bytes, by: u.fullName || u.username } });
    return res;
  } catch (e) {
    console.error("backup", e);
    return new Response((e as Error).message, { status: 500 });
  }
}
