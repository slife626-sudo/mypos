import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { campaignBy } from "@/lib/web-home";
import { shopBase } from "@/lib/shop";
import { CampHead } from "../../_c/CampSections";
import { Crumb } from "../../_c/Header";
import { Listing, type SP } from "../../_c/Listing";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<SP> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await campaignBy({ slug: decodeURIComponent((await params).slug) });
  return c ? { title: c.title, description: c.subtitle ?? undefined, openGraph: { title: c.title, images: c.image ? [c.image] : undefined } } : {};
}

/** একটা ক্যাম্পেইনের পাতা: ব্যানার/রঙিন হেডার, কাউন্টডাউন, শর্ত, সব বই (ফিল্টারসহ) */
export default async function OfferPage({ params, searchParams }: P) {
  const [{ slug }, sp, base] = await Promise.all([params, searchParams, shopBase()]);
  const c = await campaignBy({ slug: decodeURIComponent(slug) });
  if (!c || (!c.live && !(c.endsAt && new Date(c.endsAt) < new Date()))) notFound();
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], ["আজকের অফার", "/offers"], [c.title, null]]} />
      <div className="sc offhero">
        {c.banner && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.banner} alt={c.title} className="offban" />
        )}
        <CampHead c={c} big />
        {c.description && <div className="offd">{c.description}</div>}
        {!c.live && <p className="offover">এই অফারের সময় শেষ হয়ে গেছে। নিচের বইগুলো এখন সাধারণ দামে।</p>}
      </div>
      {c.live ? (
        <Listing base={base} path={`/offer/${c.slug}`} sp={sp} query={{ source: "campaign", campaignId: c.id, sortBy: "manual" }} facets={{ categories: true, authors: true, publishers: true }} />
      ) : (
        <div className="sc empty">
          <a className="more" href={`${base}/offers`}>
            চলতি অফারগুলো দেখুন
          </a>
        </div>
      )}
    </>
  );
}
