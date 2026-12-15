import { notFound } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { loadCategoryTree } from "@/lib/categories";
import { landingById, landingData, savedLayouts } from "@/lib/landing";
import { campaignOptions } from "@/lib/web-home";
import { Builder } from "../builder/Builder";
import { shopUrlOf } from "../url";

export const metadata = { title: "Landing page builder" };
export const dynamic = "force-dynamic";

/** ল্যান্ডিং পেইজ বিল্ডার — পুরো পর্দা জুড়ে */
export default async function EditLanding({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePerm("item-categories.edit");
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const page = await landingById(id);
  if (!page) notFound();
  const [data, layouts, tree, camps] = await Promise.all([landingData(page.doc), savedLayouts(), loadCategoryTree(), campaignOptions()]);
  return (
    <>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css" precedence="default" />
      <Builder page={page} data={data} layouts={layouts} cats={tree.list.filter((x) => x.active).map((x) => ({ id: x.id, name: x.path }))} camps={camps} shopUrl={shopUrlOf()} canDelete={user.perms.has("item-categories.delete")} />
    </>
  );
}
