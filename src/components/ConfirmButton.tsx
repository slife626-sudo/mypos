"use client";

/** ডিলিটের মতো কাজের আগে নিশ্চিত হওয়ার বাটন (ফর্মের ভেতরে ব্যবহার করুন) */
export function ConfirmButton({ message, children, className, title, label }: { message: string; children: React.ReactNode; className?: string; title?: string; label?: string }) {
  return (
    <button
      title={title}
      aria-label={label}
      className={className ?? "btn-danger"}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
