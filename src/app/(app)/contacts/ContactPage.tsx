"use client";

import { useRouter } from "next/navigation";
import { ContactForm } from "@/components/ContactForm";
import type { ContactInput } from "@/lib/contact-types";

/** পূর্ণ পেইজের ফর্ম — সেভ হলে তালিকায় ফেরত */
export function ContactPage({ initial, lang }: { initial: ContactInput; lang: "bn" | "en" }) {
  const router = useRouter();
  return (
    <ContactForm
      initial={initial}
      lang={lang}
      mode="page"
      onSaved={() => {
        router.push("/contacts?ok=saved");
        router.refresh();
      }}
      onCancel={() => router.push("/contacts")}
    />
  );
}
