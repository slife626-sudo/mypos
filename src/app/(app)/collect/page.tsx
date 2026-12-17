import { requirePerm } from "@/lib/auth";
import { collectReady, loadCenter } from "@/lib/collect";
import { companyName } from "@/lib/share";
import { Center } from "./Center";

export const metadata = { title: "দেনা-পাওনা ও আদায়" };

export default async function Collect({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requirePerm("reports.view");
  const [data, company, ready, sp] = await Promise.all([loadCenter(), companyName("bn"), collectReady(), searchParams]);
  return <Center data={data} company={company} ready={ready} tab={sp.tab ?? ""} can={{ write: ready && user.perms.has("vouchers.create"), money: user.perms.has("vouchers.create"), account: ready && user.perms.has("accounts.create"), edit: ready && user.perms.has("accounts.edit") }} />;
}
