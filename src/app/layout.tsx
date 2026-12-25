import type { Metadata } from "next";
import { getLang } from "@/lib/i18n";
import "@fontsource/noto-sans-bengali/400.css";
import "@fontsource/noto-sans-bengali/500.css";
import "@fontsource/noto-sans-bengali/600.css";
import "@fontsource/noto-sans-bengali/700.css";
import "./fonts.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "MY ERP", template: "%s | MY ERP" },
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang}>
      <body className="min-h-screen bg-[#f3f4f8] font-sans text-gray-900 antialiased">{children}</body>
    </html>
  );
}
