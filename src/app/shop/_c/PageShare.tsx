"use client";

import { toast } from "./cart";

/** এই পাতার লিংক শেয়ার (ফিল্টার/সাজানোসহ) — ক্যাটাগরি, খোঁজার ফল ইত্যাদির উপরের সবুজ অংশে */
export function PageShare({ title }: { title: string }) {
  const url = () => window.location.href.split("#")[0];
  const win = (u: string) => window.open(u, "_blank", "noopener,width=640,height=560");
  return (
    <div className="pgsh">
      <span>শেয়ার:</span>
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
      <button type="button" onClick={() => win(`https://wa.me/?text=${encodeURIComponent(`${title}\n${url()}`)}`)}>
        <i className="bi bi-whatsapp" /> WhatsApp
      </button>
      <button type="button" onClick={() => win(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url())}`)}>
        <i className="bi bi-facebook" /> Facebook
      </button>
    </div>
  );
}
