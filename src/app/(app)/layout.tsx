import { Nav } from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  return (
    <>
      <Nav user={user} lang={lang} logoutLabel={t("logout")} dashLabel={t("dashboard")} />
      <main className="w-full px-3 pb-24 pt-3 md:px-4 md:py-6">{children}</main>
    </>
  );
}
