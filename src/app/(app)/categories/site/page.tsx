import { Flash } from "@/components/Flash";
import { requirePerm } from "@/lib/auth";
import { getPages, getSite } from "@/lib/shop";
import { CatTabs } from "../CatTabs";
import { saveSite } from "../site-actions";
import { SiteEditor } from "./SiteEditor";

export const metadata = { title: "Website settings" };
export const dynamic = "force-dynamic";

/** পাবলিক ওয়েবসাইটের সেটিং: নাম, লোগো, হটলাইন, ফুটার, আলাদা পাতা */
export default async function SiteSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const user = await requirePerm("item-categories.view");
  const sp = await searchParams;
  const [site, pages] = await Promise.all([getSite(), getPages()]);
  const shopHost = (process.env.SHOP_HOSTS ?? "").split(",")[0]?.trim();
  const shopUrl = shopHost ? `https://${shopHost}` : "/shop";
  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-bold">ওয়েবসাইট সেটিং</h1>
        <p className="text-sm text-gray-500">
          পাবলিক ওয়েবসাইটের নাম, লোগো, যোগাযোগ, ফুটার ও আলাদা পাতা। ওয়েবসাইট:{" "}
          <a href={shopUrl} target="_blank" className="text-brand underline">
            {shopUrl}
          </a>
          {!shopHost && <span className="text-amber-700"> (নিজের ডোমেইন যোগ করলে সেখানেও খুলবে)</span>}
        </p>
      </div>
      <CatTabs active="site" />
      <Flash ok={sp.ok === "saved" ? "সেভ হয়েছে — ওয়েবসাইটে কয়েক সেকেন্ডের মধ্যে দেখাবে" : undefined} />
      {user.perms.has("item-categories.edit") ? <SiteEditor site={site} pages={pages} action={saveSite} shopUrl={shopUrl} /> : <div className="card text-sm">শুধু দেখার অনুমতি আছে।</div>}
    </div>
  );
}
