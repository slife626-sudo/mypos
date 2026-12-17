import { requirePerm } from "@/lib/auth";
import { todayDhaka } from "@/lib/docs";
import { loadRunning, pressReady, pressSettings, taskFor } from "@/lib/press";
import { productionReady } from "@/lib/production";
import { NotReady } from "../NotReady";
import { NeedSql6, ProdNav } from "../ProdNav";
import { Schedule } from "./Schedule";

export const metadata = { title: "সময়সূচি" };

export default async function SchedulePage() {
  const user = await requirePerm("production.view");
  if (!(await productionReady())) return <NotReady />;
  const ok = await pressReady();
  const [run, set] = ok ? await Promise.all([loadRunning(), pressSettings()]) : [[], null];
  return (
    <div className="space-y-4">
      <ProdNav user={user} at="schedule" />
      <div>
        <h1 className="text-xl font-bold">সময়সূচি</h1>
        <p className="text-sm text-gray-700">যেটা আগে দিতে হবে সেটা আগে বসে, জরুরি হলে সবার আগে। কাজ, ফেরত লিখলে এই হিসাব নিজে থেকে এগোয়।</p>
      </div>
      {!ok || !set ? <NeedSql6 /> : <Schedule tasks={run.map(taskFor).filter((t) => t.press > 0 || t.bind > 0 || t.ready > 0)} init={set.caps} today={todayDhaka()} canEdit={user.perms.has("production.work")} />}
    </div>
  );
}
