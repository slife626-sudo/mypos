import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPages, shopBase } from "@/lib/shop";
import { Crumb } from "../../_c/Header";

type P = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { slug } = await params;
  const p = (await getPages()).find((x) => x.slug === slug);
  return p ? { title: p.title } : {};
}

/** আলাদা লেখার পাতা (গোপনীয়তা নীতি, শর্তাবলী, যোগাযোগ…) — ERP-র সাইট সেটিং থেকে */
export default async function StaticPage({ params }: P) {
  const [{ slug }, base] = await Promise.all([params, shopBase()]);
  const p = (await getPages()).find((x) => x.slug === slug);
  if (!p) notFound();
  return (
    <>
      <Crumb base={base} items={[["হোম", ""], [p.title, null]]} />
      <article className="sc spage">
        <h1>{p.title}</h1>
        {p.body
          .split(/\n{2,}/)
          .filter((x) => x.trim())
          .map((para, i) => (
            <p key={i}>
              {para.split("\n").map((ln, k) => (
                <span key={k}>
                  {k > 0 && <br />}
                  {ln}
                </span>
              ))}
            </p>
          ))}
      </article>
    </>
  );
}
