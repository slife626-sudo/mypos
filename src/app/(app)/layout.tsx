import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  return (
    <>
      <Nav user={user} lang={lang} logoutLabel={t("logout")} dashLabel={t("dashboard")} />
      <main className="mx-auto max-w-7xl p-4 md:p-6">{children}</main>
    </>
  );
}
