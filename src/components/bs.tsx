/**
 * আইটেম পেইজের জন্য Bootstrap 5-এর মতো দেখতে ছোট UI অংশ (Tailwind দিয়ে)।
 * পুরনো সিস্টেমের item_add.html আর items_management_page.html-এর হুবহু চেহারা রাখতে।
 */
import type { ReactNode } from "react";

export const bs = {
  input:
    "block w-full rounded-[.375rem] border border-[#dee2e6] bg-white px-3 py-1.5 text-[.95rem] leading-normal text-[#212529] outline-none transition focus:border-[#86b7fe] focus:shadow-[0_0_0_.25rem_rgba(13,110,253,.25)] disabled:bg-[#e9ecef] disabled:opacity-100",
  select:
    "block w-full rounded-[.375rem] border border-[#dee2e6] bg-white px-3 py-1.5 text-[.95rem] leading-normal text-[#212529] outline-none transition focus:border-[#86b7fe] focus:shadow-[0_0_0_.25rem_rgba(13,110,253,.25)] disabled:bg-[#e9ecef]",
  inputSm:
    "block w-full rounded-[.25rem] border border-[#dee2e6] bg-white px-2 py-1 text-sm text-[#212529] outline-none focus:border-[#86b7fe] focus:shadow-[0_0_0_.2rem_rgba(13,110,253,.25)]",
  label: "mb-[.35rem] block text-[.8rem] font-semibold text-[#212529]",
  addon: "flex items-center rounded-[.375rem] border border-[#dee2e6] bg-[#e9ecef] px-3 text-[.95rem] text-[#212529]",
  card: "rounded-lg border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(0,0,0,.03)]",
  cardHeader: "rounded-t-lg border-b border-[#eceef1] bg-white px-4 py-3",
  cardTitle: "m-0 flex items-center text-[.95rem] font-semibold",
  cardSub: "mt-[.1rem] text-[.75rem] text-[#6b7280]",
  hint: "text-[.78rem] text-[#6b7280]",
  btn: "inline-flex items-center justify-center gap-1.5 rounded-[.375rem] border px-3 py-1.5 text-[.95rem] leading-normal transition disabled:pointer-events-none disabled:opacity-65",
  btnSm: "inline-flex items-center justify-center gap-1 rounded-[.25rem] border px-2 py-1 text-sm leading-normal transition disabled:pointer-events-none disabled:opacity-65",
  primary: "border-[#0d6efd] bg-[#0d6efd] text-white hover:border-[#0a58ca] hover:bg-[#0b5ed7]",
  secondary: "border-[#6c757d] bg-[#6c757d] text-white hover:bg-[#5c636a]",
  light: "border-[#dee2e6] bg-[#f8f9fa] text-[#212529] hover:bg-[#e9ecef]",
  outPrimary: "border-[#0d6efd] bg-white text-[#0d6efd] hover:bg-[#0d6efd] hover:text-white",
  outSecondary: "border-[#6c757d] bg-white text-[#6c757d] hover:bg-[#6c757d] hover:text-white",
  outDanger: "border-[#dc3545] bg-white text-[#dc3545] hover:bg-[#dc3545] hover:text-white",
};

/* ───────── আইকন (stroke SVG) ───────── */
const P: Record<string, ReactNode> = {
  back: <path d="M19 12H5M12 19l-7-7 7-7" />,
  folder: <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </>
  ),
  globeOff: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20" />
    </>
  ),
  barcode: <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M14 8v8M17 8v8" />,
  trash: <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />,
  check: <path d="M20 6 9 17l-5-5" />,
  doc: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 9h10M7 13h10M7 17h6" />
    </>
  ),
  tag: (
    <>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z" />
      <circle cx="7" cy="7" r="1.5" />
    </>
  ),
  box: (
    <>
      <path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z" />
      <path d="M3.3 7 12 12l8.7-5M12 22V12" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  tags: (
    <>
      <path d="M9 5H2v7l6.3 6.3a2 2 0 0 0 2.8 0l4.2-4.2a2 2 0 0 0 0-2.8z" />
      <path d="M6 9h.01M15 5l6.3 6.3a2 2 0 0 1 0 2.8L17 18.4" />
    </>
  ),
  up: <path d="M12 19V5M5 12l7-7 7 7" />,
  tree: (
    <>
      <rect x="9" y="2" width="6" height="5" rx="1" />
      <rect x="2" y="17" width="6" height="5" rx="1" />
      <rect x="16" y="17" width="6" height="5" rx="1" />
      <path d="M12 7v5M5 17v-5h14v5" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
    </>
  ),
  toggle: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="6" />
      <circle cx="16" cy="12" r="3" />
    </>
  ),
  pin: <path d="M12 17v5M5 17h14l-3-5V4H8v8z" />,
  star: <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2L7 14.2 2 9.3l6.9-1z" />,
  flame: <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z" />,
  info: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </>
  ),
  building: (
    <>
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01" />
    </>
  ),
  bell: <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a2 2 0 0 0 3.4 0" />,
  store: <path d="M3 9l1.5-5h15L21 9M3 9h18a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M5 12v9h14v-9M10 21v-5h4v5" />,
  pencil: <path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z" />,
  copy: (
    <>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  printer: (
    <>
      <path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </>
  ),
  refresh: <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  upload: (
    <>
      <path d="M16 16l-4-4-4 4M12 12v9" />
      <path d="M20.4 18.4A5 5 0 0 0 18 9h-1.3A8 8 0 1 0 3 16.3" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </>
  ),
  reset: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </>
  ),
  left: <path d="m15 18-6-6 6-6" />,
  right: <path d="m9 18 6-6-6-6" />,
  octagonX: (
    <>
      <path d="M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9z" />
      <path d="m15 9-6 6M9 9l6 6" />
    </>
  ),
  warn: (
    <>
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  tablet: (
    <>
      <rect x="5" y="2" width="14" height="20" rx="2" />
      <path d="M12 18h.01" />
    </>
  ),
  cash: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 12h.01M18 12h.01" />
    </>
  ),
  fileText: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M8 13h8M8 17h6" />
    </>
  ),
  book: (
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
    </>
  ),
};

export type IconName = keyof typeof P;

export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`inline-block h-[1em] w-[1em] flex-none fill-none stroke-current align-[-.14em] [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2] ${className}`}
    >
      {P[name]}
    </svg>
  );
}

/** Bootstrap form-switch */
export function Switch({
  checked,
  onChange,
  disabled,
  id,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  id?: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-[1.15em] w-[2.2em] flex-none cursor-pointer rounded-full border transition disabled:cursor-default ${
        checked ? "border-[#0d6efd] bg-[#0d6efd]" : "border-[#bfc4c9] bg-white"
      } focus:shadow-[0_0_0_.25rem_rgba(13,110,253,.25)] focus:outline-none`}
    >
      <span
        className={`absolute top-1/2 h-[.8em] w-[.8em] -translate-y-1/2 rounded-full transition-all ${
          checked ? "left-[calc(100%-.95em)] bg-white" : "left-[.12em] bg-[#bfc4c9]"
        }`}
      />
    </button>
  );
}

/** Bootstrap form-floating — লেবেল ঘরের ভেতরে, লিখলে উপরে ছোট হয়ে যায় */
export function Floating({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="relative">
      {children}
      <label className="pointer-events-none absolute top-0 left-0 origin-[0_0] translate-x-[.15rem] translate-y-[-.5rem] scale-[.85] truncate px-3 pt-[1rem] text-[.95rem] text-[#6b7280] opacity-80 transition peer-placeholder-shown:translate-x-0 peer-placeholder-shown:translate-y-0 peer-placeholder-shown:scale-100 peer-placeholder-shown:opacity-100 peer-focus:translate-x-[.15rem] peer-focus:translate-y-[-.5rem] peer-focus:scale-[.85] peer-focus:opacity-80">
        {label}
      </label>
    </div>
  );
}

export const floatingInput =
  "peer block h-[calc(3.5rem+2px)] w-full rounded-[.375rem] border border-[#dee2e6] bg-white px-3 pt-[1.625rem] pb-[.625rem] text-[.95rem] text-[#212529] outline-none transition placeholder:text-transparent focus:border-[#86b7fe] focus:shadow-[0_0_0_.25rem_rgba(13,110,253,.25)] disabled:bg-[#e9ecef]";

/** select-এর জন্য floating (লেবেল সবসময় উপরে) */
export function FloatingSelect({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="relative">
      {children}
      <label className="pointer-events-none absolute top-0 left-0 origin-[0_0] translate-x-[.15rem] translate-y-[-.5rem] scale-[.85] truncate px-3 pt-[1rem] text-[.95rem] text-[#6b7280] opacity-80">
        {label}
      </label>
    </div>
  );
}

export const floatingSelect =
  "block h-[calc(3.5rem+2px)] w-full rounded-[.375rem] border border-[#dee2e6] bg-white px-3 pt-[1.625rem] pb-[.625rem] text-[.95rem] text-[#212529] outline-none transition focus:border-[#86b7fe] focus:shadow-[0_0_0_.25rem_rgba(13,110,253,.25)] disabled:bg-[#e9ecef]";
