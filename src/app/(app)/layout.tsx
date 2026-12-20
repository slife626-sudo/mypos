import { Nav } from "@/components/Nav";
import { ModMain } from "@/components/ModMain";
import { MENU } from "@/lib/permissions";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const { lang, t } = await getT();
  return (
    <>
      <Nav user={user} lang={lang} logoutLabel={t("logout")} dashLabel={t("dashboard")} />
      <ModMain groups={MENU.map((g) => ({ key: g.key, hrefs: g.items.map((i) => i.href) }))}>{children}</ModMain>
    </>
  );
}
