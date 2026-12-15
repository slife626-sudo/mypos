import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { saveCampaign } from "../../campaign-actions";
import { CampaignEditor } from "../CampaignEditor";
import { campaignFormOptions } from "../opts";

export const metadata = { title: "New campaign" };

export default async function NewCampaign() {
  await requirePerm("item-categories.create");
  const o = await campaignFormOptions();
  return (
    <div className="max-w-4xl space-y-3">
      <Link href="/categories/campaigns" className="text-sm text-brand hover:underline">
        ← ক্যাম্পেইন
      </Link>
      <h1 className="text-xl font-bold">নতুন ক্যাম্পেইন / অফার</h1>
      <CampaignEditor
        {...o}
        action={saveCampaign.bind(null, null)}
        initial={{
          title: "",
          slug: "",
          kind: "discount",
          badge: "",
          color: "#dc3545",
          subtitle: "",
          description: "",
          discountPct: "",
          scope: "items",
          scopeId: "",
          lines: [],
          imageUrl: "",
          bannerUrl: "",
          startsAt: "",
          endsAt: "",
          active: true,
          showHome: true,
        }}
      />
    </div>
  );
}
