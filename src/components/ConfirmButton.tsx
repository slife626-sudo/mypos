"use client";

/** ডিলিটের মতো কাজের আগে নিশ্চিত হওয়ার বাটন (ফর্মের ভেতরে ব্যবহার করুন) */
export function ConfirmButton({ message, children, className }: { message: string; children: React.ReactNode; className?: string }) {
  return (
    <button
      className={className ?? "btn-danger"}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
