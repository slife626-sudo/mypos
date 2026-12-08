"use client";

import { useEffect, useState } from "react";

/** রিঅর্ডার লেভেলের ঘরে কিছু বদলালে উপরে "Save changes (n)" — ফর্মটা টেবিলের চারপাশে */
export function ReorderSaveButton({ formId, lang }: { formId: string; lang: "bn" | "en" }) {
  const bn = lang === "bn";
  const [dirty, setDirty] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null;
    if (!form) return;
    const count = () => {
      let n = 0;
      form.querySelectorAll<HTMLInputElement>("input[data-orig]").forEach((el) => {
        const changed = el.value.trim() !== (el.dataset.orig ?? "");
        el.classList.toggle("rl-dirty", changed);
        if (changed) n++;
      });
      setDirty(n);
    };
    const submit = () => setSaving(true);
    form.addEventListener("input", count);
    form.addEventListener("submit", submit);
    // সেভ না করে পেইজ ছাড়লে সতর্কতা
    const leave = (e: BeforeUnloadEvent) => {
      if (form.querySelector("input.rl-dirty") && !form.dataset.submitting) e.preventDefault();
    };
    const mark = () => (form.dataset.submitting = "1");
    form.addEventListener("submit", mark);
    window.addEventListener("beforeunload", leave);
    return () => {
      form.removeEventListener("input", count);
      form.removeEventListener("submit", submit);
      form.removeEventListener("submit", mark);
      window.removeEventListener("beforeunload", leave);
    };
  }, [formId]);

  return (
    <button
      type="submit"
      form={formId}
      disabled={saving}
      className={`btn-primary whitespace-nowrap ${dirty ? "animate-pulse bg-red-600 hover:bg-red-700" : "opacity-60"}`}
      title={bn ? "রিঅর্ডার লেভেলের ঘরে লিখে এখানে চাপুন" : "Type reorder levels, then press here"}
    >
      💾 {saving ? (bn ? "সেভ হচ্ছে…" : "Saving…") : bn ? `পরিবর্তন সেভ করুন${dirty ? ` (${dirty})` : ""}` : `Save changes${dirty ? ` (${dirty})` : ""}`}
    </button>
  );
}
