import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type Run = { at: string; bytes: number; by?: string };
/** site_settings-এর 'backup' ঘর। চাবির শুধু ছাপ (hash) থাকে, আসল চাবি নয় */
export type BackupState = { keyHash?: string; keyAt?: string; hand?: Run; drive?: Run };

export async function backupState(): Promise<BackupState> {
  const r = await db.execute(sql`select value from site_settings where key = 'backup'`);
  return ((r.rows[0] as { value: BackupState } | undefined)?.value ?? {}) as BackupState;
}
export async function patchState(p: Partial<BackupState>) {
  await db.execute(sql`insert into site_settings (key, value, updated_at) values ('backup', ${JSON.stringify(p)}::jsonb, now())
    on conflict (key) do update set value = site_settings.value || excluded.value, updated_at = now()`);
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export async function newKey(): Promise<string> {
  const k = randomBytes(32).toString("base64url");
  await patchState({ keyHash: hash(k), keyAt: new Date().toISOString() });
  return k;
}
export async function keyOk(req: Request): Promise<boolean> {
  const k = /^Bearer ([\w-]{40,60})$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!k) return false;
  const want = (await backupState()).keyHash;
  return Boolean(want) && timingSafeEqual(Buffer.from(hash(k)), Buffer.from(want!));
}
