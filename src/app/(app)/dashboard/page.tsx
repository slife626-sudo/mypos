import Link from "next/link";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { customers, items, suppliers, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getT, num } from "@/lib/i18n";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  const { denied } = await searchParams;

  const [[i], [c], [s], [u]] = await Promise.all([
    db.select({ n: count() }).from(items).where(eq(items.active, true)),
    db.select({ n: count() }).from(customers).where(eq(customers.active, true)),
    db.select({ n: count() }).from(suppliers).where(eq(suppliers.active, true)),
    db.select({ n: count() }).from(users).where(eq(users.active, true)),
  ]);

  const cards = [
    { label: lang === "bn" ? "সক্রিয় আইটেম" : "Active items", n: i.n, href: "/m/items", perm: "items.view" },
    { label: lang === "bn" ? "কাস্টমার" : "Customers", n: c.n, href: "/m/customers", perm: "customers.view" },
    { label: lang === "bn" ? "সাপ্লায়ার" : "Suppliers", n: s.n, href: "/m/suppliers", perm: "suppliers.view" },
    { label: lang === "bn" ? "ইউজার" : "Users", n: u.n, href: "/config/users", perm: "users.manage" },
  ];

  return (
    <div className="space-y-6">
      {denied && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{t("denied")}</p>}
      <div className="card border-t-4 border-t-brand">
        <h1 className="text-2xl font-bold">
          {t("welcome")}, {user.fullName}
        </h1>
        <p className="mt-1 text-sm text-gray-500">{t("phase2")}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((k) => {
          const body = (
            <div className="card h-full transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="text-xs font-semibold tracking-wide text-gray-500 uppercase">{k.label}</div>
              <div className="mt-2 text-3xl font-bold">{num(k.n, lang)}</div>
            </div>
          );
          return user.perms.has(k.perm) ? (
            <Link key={k.href} href={k.href}>
              {body}
            </Link>
          ) : (
            <div key={k.href}>{body}</div>
          );
        })}
      </div>
    </div>
  );
}
