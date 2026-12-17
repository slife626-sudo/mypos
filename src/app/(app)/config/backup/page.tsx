import { requirePerm } from "@/lib/auth";
import { backupState, type Run } from "@/lib/backup/state";
import { BackupPanel } from "./BackupPanel";

export const metadata = { title: "ব্যাকআপ" };
export const dynamic = "force-dynamic";

const when = (r?: Run) =>
  r && {
    text: new Intl.DateTimeFormat("bn-BD", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Dhaka" }).format(new Date(r.at)),
    days: Math.floor((Date.now() - Date.parse(r.at)) / 86_400_000),
    mb: Math.max(0.1, r.bytes / 1048576).toLocaleString("bn-BD", { maximumFractionDigits: 1 }),
    big: r.bytes > 40 * 1048576,
    by: r.by,
  };

export default async function BackupPage() {
  const u = await requirePerm("users.manage");
  if (!u.isSuperadmin) return <p className="card">ব্যাকআপে সব হিসাব ও কাস্টমারের তথ্য থাকে, তাই এটা শুধু সুপার-অ্যাডমিন নিতে পারেন।</p>;
  const s = await backupState();
  return <BackupPanel hand={when(s.hand)} drive={when(s.drive)} linked={Boolean(s.keyHash)} />;
}
