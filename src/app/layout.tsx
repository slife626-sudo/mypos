import type { Metadata } from "next";
import { Noto_Sans_Bengali } from "next/font/google";
import { getLang } from "@/lib/i18n";
import "./globals.css";

const bengali = Noto_Sans_Bengali({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bengali",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "WIL ERP", template: "%s | WIL ERP" },
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} className={bengali.variable}>
      <body className="min-h-screen bg-[#f3f4f8] font-sans text-gray-900 antialiased">{children}</body>
    </html>
  );
}
