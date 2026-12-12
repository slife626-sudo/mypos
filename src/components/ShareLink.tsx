"use client";

import { useEffect, useRef, useState } from "react";

/** একটা লিংক শেয়ার: কপি, WhatsApp, Facebook, নতুন ট্যাবে খোলা — ছোট মেনু */
export function ShareLink({ url, title, label = "শেয়ার", className = "" }: { url: string; title: string; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", on);
    return () => document.removeEventListener("mousedown", on);
  }, [open]);
  const full = () => (url.startsWith("http") ? url : `${window.location.origin}${url}`);
  const win = (u: string) => window.open(u, "_blank", "noopener,width=640,height=560");
  const item = "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-gray-50";
  return (
    <span ref={box} className="relative inline-block">
      <button type="button" onClick={() => setOpen((x) => !x)} className={className || "rounded border border-sky-300 px-2 py-1 text-xs text-sky-700 hover:bg-sky-50"} title="ওয়েবসাইটের লিংক শেয়ার করুন">
        🔗 {label}
      </button>
      {open && (
        <span className="absolute right-0 z-30 mt-1 block w-52 overflow-hidden rounded-lg border bg-white py-1 text-gray-700 shadow-lg">
          <button
            type="button"
            className={item}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(full());
                setDone(true);
                setTimeout(() => setDone(false), 1500);
              } catch {
                prompt("লিংকটা কপি করুন:", full());
              }
            }}
          >
            📋 {done ? "কপি হয়েছে ✓" : "লিংক কপি"}
          </button>
          <button type="button" className={item} onClick={() => win(`https://wa.me/?text=${encodeURIComponent(`${title}\n${full()}`)}`)}>
            💬 WhatsApp
          </button>
          <button type="button" className={item} onClick={() => win(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(full())}`)}>
            📘 Facebook
          </button>
          <a href={full()} target="_blank" rel="noopener" className={item}>
            ↗ ওয়েবসাইটে খুলুন
          </a>
          <span className="block truncate border-t px-3 py-1 font-mono text-[10px] text-gray-400" title={url}>
            {url}
          </span>
        </span>
      )}
    </span>
  );
}
