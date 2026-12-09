import { getT } from "@/lib/i18n";
import { loginAction } from "../actions";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Login" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { t, lang } = await getT();
  const { e } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm space-y-4 border-t-4 border-t-brand">
        <h1 className="text-xl font-bold">{t("appName")}</h1>
        {e && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{t("badLogin")}</p>}
        <LoginForm
          action={loginAction}
          labels={{ username: t("username"), password: t("password"), login: t("login"), wait: lang === "bn" ? "লগইন হচ্ছে…" : "Signing in…" }}
        />
      </div>
    </main>
  );
}
