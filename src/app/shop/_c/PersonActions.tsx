"use client";

import { toast } from "./cart";

/** লেখক / প্রকাশনীর পাতার বোতাম: বই তালিকা, লিংক কপি, WhatsApp, Facebook (আর ওয়েবসাইট থাকলে) */
export function PersonActions({ name, website }: { name: string; website: string | null }) {
  const url = () => window.location.href.split("#")[0].split("?")[0];
  const open = (u: string) => window.open(u, "_blank", "noopener,width=640,height=560");
  return (
    <div className="pfa">
      <a href="#books" onClick={(e) => (e.preventDefault(), document.getElementById("books")?.scrollIntoView({ behavior: "smooth", block: "start" }))}>
        <i className="bi bi-list-ul" /> বই তালিকা
      </a>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url());
            toast("লিংক কপি হয়েছে");
          } catch {
            toast("কপি করা যায়নি", false);
          }
        }}
      >
        <i className="bi bi-link-45deg" /> লিংক কপি
      </button>
      <button type="button" className="wa" onClick={() => open(`https://wa.me/?text=${encodeURIComponent(`${name}\n${url()}`)}`)}>
        <i className="bi bi-whatsapp" /> WhatsApp
      </button>
      <button type="button" className="fb" onClick={() => open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url())}`)}>
        <i className="bi bi-facebook" /> Facebook
      </button>
      {website && (
        <a href={website} target="_blank" rel="noopener">
          <i className="bi bi-globe" /> ওয়েবসাইট
        </a>
      )}
    </div>
  );
}
