import Link from "next/link";
import type { PackPart } from "@/lib/shop";
import { tk } from "@/lib/shop";
import { Cover } from "./BookCard";

const bn = (n: number) => n.toLocaleString("bn-BD", { useGrouping: false });

/** প্যাকেজের পাতায় "এই প্যাকেজের বইসমূহ" — প্রচ্ছদ ও নাম | লেখক | পৃষ্ঠা | মূল্য | বাঁধাই, নিচে মোট হিসাব */
export function PackageParts({ parts, base, price }: { parts: PackPart[]; base: string; price: number }) {
  if (!parts.length) return null;
  const books = parts.reduce((a, x) => a + x.qty, 0);
  const sep = parts.reduce((a, x) => a + x.price * x.qty, 0);
  const mrpT = parts.reduce((a, x) => a + x.mrp * x.qty, 0);
  const save = Math.round(sep - price);
  return (
    <section className="pkgc" id="package">
      <div className="pkgh">
        <h2>
          <i className="bi bi-box-seam-fill" /> এই প্যাকেজের বইসমূহ
        </h2>
        <span className="pkgn">{bn(books)}টি বই</span>
      </div>
      <div className="pkgt" role="table" aria-label="এই প্যাকেজের বইসমূহ">
        <div className="pkgr pkghd" role="row">
          <div role="columnheader">বইয়ের নাম</div>
          <div role="columnheader">লেখক</div>
          <div role="columnheader" className="c">
            পৃষ্ঠা
          </div>
          <div role="columnheader" className="r">
            মূল্য
          </div>
          <div role="columnheader">বাঁধাই</div>
        </div>
        {parts.map((x) => {
          const href = `${base}/product/${x.id}`;
          return (
            <div className="pkgr" role="row" key={x.id}>
              <div className="pkgb" role="cell">
                {x.onWeb ? (
                  <Link href={href} className="pkgcv">
                    <Cover id={x.id} name={x.name} image={x.image} />
                  </Link>
                ) : (
                  <span className="pkgcv">
                    <Cover id={x.id} name={x.name} image={x.image} />
                  </span>
                )}
                <div>
                  <div className="pkgtt">
                    {x.onWeb ? <Link href={href}>{x.name}</Link> : <span>{x.name}</span>}
                    {x.qty > 1 && <span className="pkgq">× {bn(x.qty)}</span>}
                  </div>
                  {x.publisher && <small>{x.publisher}</small>}
                </div>
              </div>
              <div className="pkgp" role="cell" data-l="লেখক">
                {x.people.length ? x.people.map((p) => <div key={p}>{p}</div>) : <div>—</div>}
              </div>
              <div className="pkgpg" role="cell" data-l="পৃষ্ঠা">
                {x.pages ? bn(x.pages) : "—"}
              </div>
              <div className="pkgpr" role="cell" data-l="মূল্য">
                {x.discount > 0 && <s>{tk(x.mrp * x.qty)}</s>}
                <b>{tk(x.price * x.qty)}</b>
                {x.discount > 0 && <em>({bn(x.discount)}% ছাড়ে)</em>}
              </div>
              <div className="pkgbd" role="cell" data-l="বাঁধাই">
                {x.binding || "—"}
              </div>
            </div>
          );
        })}
      </div>
      <div className="pkgtot">
        {mrpT > sep && <span>মুদ্রিত মূল্য {tk(mrpT)}</span>}
        <span>আলাদা কিনলে {tk(sep)}</span>
        <span>প্যাকেজে {tk(price)}</span>
        {save > 0 && <b>সাশ্রয় {tk(save)}</b>}
      </div>
    </section>
  );
}
