"use client";

import { useEffect } from "react";

/**
 * - বর্তমান ফিল্টার/পেইজ মনে রাখে, যাতে Edit পেইজ থেকে ফিরে একই জায়গায় আসা যায়
 * - ?hl=কোড থাকলে সেই সারি হলুদ করে দেখায় (Edit থেকে ফেরার পর)
 */
export function ListMemory({ qs, hl }: { qs: string; hl: string }) {
  useEffect(() => {
    try {
      sessionStorage.setItem("wil_list_qs", qs);
    } catch {}
    if (hl) {
      const row = document.querySelector<HTMLTableRowElement>(`#itemRows tr[data-code="${CSS.escape(hl)}"]`);
      if (row) {
        row.classList.add("just-edited");
        row.scrollIntoView({ block: "center" });
        setTimeout(() => row.classList.remove("just-edited"), 2500);
      }
      // URL থেকে hl সরানো
      const u = new URL(location.href);
      u.searchParams.delete("hl");
      history.replaceState(null, "", u.pathname + (u.search ? u.search : ""));
    }
  }, [qs, hl]);
  return null;
}
