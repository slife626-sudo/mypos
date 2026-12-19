import { PrintButton } from "./PrintButton";

/** রিপোর্টের শিরোনাম, ফিল্টার ফর্ম (GET) আর প্রিন্ট বাটন */
export function ReportHead({
  title,
  sub,
  action,
  children,
  lang,
  rows = false,
}: {
  title: string;
  sub?: string;
  action: string;
  children: React.ReactNode;
  lang: "bn" | "en";
  /** true: ভেতরের সাজানো সারিগুলো নিজেই দেয় (দেখুন বোতামসহ) */
  rows?: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-xl font-bold">{title}</h1>
          {sub && <p className="text-sm text-gray-500">{sub}</p>}
        </div>
        <div className="no-print ml-auto">
          <PrintButton label={lang === "bn" ? "প্রিন্ট" : "Print"} />
        </div>
      </div>
      {rows ? (
        <form action={action} className="no-print card space-y-3 py-3">
          {children}
        </form>
      ) : (
        <form action={action} className="no-print card flex flex-wrap items-end gap-3 py-3">
          {children}
          <button className="btn-primary">{lang === "bn" ? "দেখুন" : "Show"}</button>
        </form>
      )}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}
