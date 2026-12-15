import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { CAT, isCatKind } from "@/lib/catalog";
import { getT } from "@/lib/i18n";
import { saveCat } from "../actions";
import { CatEditor } from "../CatEditor";

export const metadata = { title: "New" };

export default async function NewCat({ params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  if (!isCatKind(kind)) notFound();
  await requirePerm(`${kind}.create`);
  const { lang } = await getT();
  const bn = lang === "bn";
  const C = CAT[kind];
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-bold">{bn ? `নতুন ${C.one.bn}` : `New ${C.one.en.toLowerCase()}`}</h1>
        <Link href={`/catalog/${kind}`} className="ml-auto text-sm text-brand hover:underline">
          ← {bn ? C.title.bn : C.title.en}
        </Link>
      </div>
      <CatEditor
        kind={kind}
        lang={lang}
        isNew
        color={C.color}
        action={saveCat.bind(null, kind, null)}
        initial={{ name: "", nameBn: "", shortName: "", slug: "", img: "", bio: "", altNames: [], isPopular: false, active: true, phone: "", email: "", website: "", address: "" }}
      />
    </div>
  );
}
