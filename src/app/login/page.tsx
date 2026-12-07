import { getT } from "@/lib/i18n";
import { loginAction } from "../actions";

export const metadata = { title: "Login" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { t } = await getT();
  const { e } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form action={loginAction} className="card w-full max-w-sm space-y-4 border-t-4 border-t-brand">
        <h1 className="text-xl font-bold">{t("appName")}</h1>
        {e && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{t("badLogin")}</p>}
        <div>
          <label className="label" htmlFor="username">{t("username")}</label>
          <input id="username" name="username" className="input" autoComplete="username" required autoFocus />
        </div>
        <div>
          <label className="label" htmlFor="password">{t("password")}</label>
          <input id="password" name="password" type="password" className="input" autoComplete="current-password" required />
        </div>
        <button className="btn-primary w-full justify-center py-2">{t("login")}</button>
      </form>
    </main>
  );
}
