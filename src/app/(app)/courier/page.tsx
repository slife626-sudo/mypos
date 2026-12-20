import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePerm } from "@/lib/auth";
import { courierFlagReady, courierReady, drafts, pendingWhere, type Parcel } from "@/lib/courier";
import { statusGroup } from "@/lib/courier-shared";
import { todayDhaka } from "@/lib/docs";
import { balance, sfReady } from "@/lib/steadfast";
import { flowCounts } from "@/lib/order-flow";
import { CourierCenter } from "./CourierCenter";

export const metadata = { title: "কুরিয়ার (Steadfast)" };
export const dynamic = "force-dynamic";

export default async function Courier({ searchParams }: { searchParams: Promise<{ tab?: string; days?: string }> }) {
  const u = await requirePerm("sales.view");
  const sp = await searchParams;
  const ready = await courierReady(), keys = sfReady();
  const days = [7, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const from = new Date(Date.parse(`${todayDhaka()}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  // পাঠানো বাকি: ঠিকানা আছে এমন চালু বিল, যার কোনো চলমান পার্সেল নেই
  const [pend, parcels, bal, flow] = await Promise.all([
    pendingWhere(from).then((w) => drafts(w)),
    ready
      ? db
          .execute(sql`select p.id, p.sale_id, p.invoice, p.consignment_id::text, p.tracking_code, p.cod_amount::text, p.status, p.message, p.recipient_name, p.recipient_phone, p.recipient_address, p.note,
              p.created_at::text, p.status_at::text, u.full_name as by,
              to_char(coalesce(p.status_at, p.created_at) at time zone 'Asia/Dhaka', 'YYYY-MM') = ${todayDhaka().slice(0, 7)} as cur from courier_parcels p left join users u on u.id = p.created_by order by p.id desc limit 500`)
          .then((r) => r.rows as (Parcel & { cur: boolean })[])
      : Promise.resolve([] as (Parcel & { cur: boolean })[]),
    keys ? balance() : Promise.resolve(null),
    flowCounts(u.perms, days),
  ]);
  const pending = pend.filter((d) => !d.active);
  const flag = await courierFlagReady();
  return (
    <CourierCenter
      ready={ready}
      keys={keys}
      balance={bal}
      pending={pending}
      parcels={parcels.map((p) => ({ ...p, group: statusGroup(p.status) }))}
      key={sp.tab ?? ""}
      flow={flow}
      flag={flag}
      tab={sp.tab ?? ""}
      days={days}
      canBook={u.perms.has("sales.create")}
    />
  );
}
