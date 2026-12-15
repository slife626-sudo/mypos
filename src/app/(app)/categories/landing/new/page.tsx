import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { savedLayouts } from "@/lib/landing";
import { shopUrlOf } from "../url";
import { NewLanding } from "./NewLanding";

export const metadata = { title: "New landing page" };
export const dynamic = "force-dynamic";

export default async function NewLandingPage() {
  await requirePerm("item-categories.create");
  const mine = (await savedLayouts()).filter((x) => x.kind === "page");
  return (
    <div className="max-w-5xl space-y-3">
      <Link href="/categories/landing" className="text-sm text-brand hover:underline">
        ← ল্যান্ডিং পেইজ
      </Link>
      <h1 className="text-xl font-bold">নতুন ল্যান্ডিং পেইজ</h1>
      <NewLanding mine={mine.map((x) => ({ id: x.id, name: x.name, doc: x.doc }))} shopUrl={shopUrlOf()} />
    </div>
  );
}
