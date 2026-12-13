"use client";

/* eslint-disable @typescript-eslint/no-explicit-any -- Quill-এর ভেতরের ক্লাস (Parchment/Blot) টাইপ ছাড়া আসে */
import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import "quill/dist/quill.snow.css";

const ic = (d: string) =>
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
  undo: ic('<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>'),
  redo: ic('<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 15-6.7L21 13"/>'),
  hr: ic('<path d="M3 12h18"/><path d="M8 7h8M8 17h8" stroke-width="1.2" opacity=".5"/>'),
  html: ic('<path d="m8 8-4 4 4 4"/><path d="m16 8 4 4-4 4"/><path d="m13.5 6-3 12"/>'),
  full: ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
};

/** চিহ্ন / দোয়া — জোড়া চিহ্ন হলে মাঝে কার্সর বসে, লেখা বাছা থাকলে তার দুই পাশে বসে */
const SYMBOLS: [string, string][] = [
  ["﴿﴾", "﴿ ﴾  আয়াত"],
  ["»«", "» «  হাদীস"],
  ["«»", "« »  উদ্ধৃতি"],
  ["ﷺ", "ﷺ"],
  ["ﷻ", "ﷻ"],
  [" (সা.)", "(সা.)"],
  [" (রা.)", "(রা.)"],
  [" (রহ.)", "(রহ.)"],
  [" (আ.)", "(আ.)"],
  ["صلى الله عليه وسلم", "صلى الله عليه وسلم"],
  ["رضي الله عنه", "رضي الله عنه"],
  ["رضي الله عنها", "رضي الله عنها"],
  ["رضي الله عنهم", "رضي الله عنهم"],
  ["رحمه الله", "رحمه الله"],
  ["عليه السلام", "عليه السلام"],
  ["سبحانه وتعالى", "سبحانه وتعالى"],
  ["بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ", "بسم الله…"],
];
const PAIRS = new Set(["﴿﴾", "»«", "«»"]);

let registered = false;
function register(Quill: any) {
  if (registered) return;
  registered = true;
  const P = Quill.import("parchment");
  // আরবি ফন্ট
  const Font = Quill.import("formats/font");
  Font.whitelist = ["arabic", "serif", "monospace"];
  Quill.register(Font, true);
  const Size = Quill.import("formats/size");
  Size.whitelist = ["small", "large", "huge"];
  Quill.register(Size, true);
  // আয়াত / হাদীস / নোটের বক্স (পুরো অনুচ্ছেদে)
  const Box = new P.ClassAttributor("box", "ql-box", { scope: P.Scope.BLOCK, whitelist: ["ayah", "hadith", "note"] });
  Quill.register({ "formats/box": Box }, true);
  // আলাদা করার দাগ
  const BlockEmbed = Quill.import("blots/block/embed");
  class Hr extends BlockEmbed {
    static blotName = "hr";
    static tagName = "hr";
  }
  Quill.register(Hr, true);
  const icons = Quill.import("ui/icons");
  Object.assign(icons, ICONS);
}

/** ছবি ছোট করে (১৪০০px পর্যন্ত) Blob-এ তোলা — লেখার ভেতরে base64 ঢুকে বিবরণ ভারী হয় না */
async function uploadImage(f: File, folder: string): Promise<string> {
  let file: File = f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    if (k < 1 || f.size > 600 * 1024) {
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const png = f.type === "image/png" && f.size < 1.5 * 1024 * 1024;
      const b: Blob | null = await new Promise((r) => c.toBlob(r, png ? "image/png" : "image/jpeg", 0.85));
      if (b) file = new File([b], f.name.replace(/\.\w+$/, "") + (png ? ".png" : ".jpg"), { type: b.type });
    }
  } catch {
    /* ব্রাউজার না পারলে আসলটাই */
  }
  const r = await upload(`${folder}/desc_${file.name.replace(/[^\w.\-]+/g, "_").slice(-50)}`, file, { access: "public", handleUploadUrl: "/api/blob/upload" });
  return r.url;
}

/** Quill রিচ-টেক্সট এডিটর — বিবরণ ও পরিচিতি */
export function DescEditor({ initial, onChange, folder = "items" }: { initial: string; onChange: (html: string) => void; folder?: "items" | "people" }) {
  const host = useRef<HTMLDivElement>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const qRef = useRef<any>(null);
  const [full, setFull] = useState(false);
  const [src, setSrcS] = useState<string | null>(null); // HTML দেখার মোডে লেখা
  const srcRef = useRef<string | null>(null);
  const setSrc = (v: string | null) => {
    srcRef.current = v;
    setSrcS(v);
  };
  const [count, setCount] = useState({ w: 0, c: 0 });
  const [busy, setBusy] = useState("");
  const toggles = useRef({ full: () => {}, html: () => {} });

  useEffect(() => {
    let disposed = false;
    const el = host.current;
    if (!el) return;
    (async () => {
      const { default: Quill } = await import("quill");
      if (disposed || !el) return;
      register(Quill);
      el.innerHTML = "";
      const editor = document.createElement("div");
      el.appendChild(editor);
      let raw = true; // নিজের লেখা লোড / HTML থেকে ফেরানো — তখন পেস্ট-পরিষ্কার চলবে না
      const insertImages = async (range: { index: number } | null, files: File[]) => {
        const imgs = files.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
        if (!imgs.length) return;
        let at = range?.index ?? quill.getLength();
        for (const f of imgs) {
          setBusy(`ছবি আপলোড হচ্ছে… (${f.name})`);
          try {
            const url = await uploadImage(f, folder);
            quill.insertEmbed(at, "image", url, "user");
            at += 1;
            quill.setSelection(at, 0, "silent");
          } catch (e) {
            alert(`ছবি আপলোড হয়নি: ${(e as Error).message}\n(Vercel-এ Blob স্টোর যুক্ত আছে কিনা দেখুন)`);
          }
        }
        setBusy("");
      };
      const quill: any = new Quill(editor, {
        theme: "snow",
        modules: {
          history: { delay: 1000, maxStack: 200 },
          uploader: { mimetypes: ["image/png", "image/jpeg", "image/webp"], handler: (range: { index: number }, files: File[]) => void insertImages(range, files) },
          toolbar: {
            container: [
              ["undo", "redo"],
              [{ header: [false, 1, 2, 3, 4] }],
              [{ font: [false, "arabic", "serif", "monospace"] }],
              [{ size: ["small", false, "large", "huge"] }],
              ["bold", "italic", "underline", "strike"],
              [{ color: [] }, { background: [] }],
              [{ script: "sub" }, { script: "super" }],
              [{ list: "ordered" }, { list: "bullet" }, { indent: "-1" }, { indent: "+1" }],
              [{ direction: "rtl" }, { align: [] }],
              [{ box: [false, "ayah", "hadith", "note"] }, "blockquote", "code-block", "hr"],
              [{ sym: [false, ...SYMBOLS.map((s) => s[0])] }],
              ["link", "image", "video"],
              ["clean", "html", "full"],
            ],
            handlers: {
              undo() {
                quill.getModule("history").undo();
              },
              redo() {
                quill.getModule("history").redo();
              },
              hr() {
                const r = quill.getSelection(true);
                quill.insertEmbed(r.index, "hr", true, "user");
                quill.setSelection(r.index + 1, 0, "silent");
              },
              sym(v: string) {
                if (!v) return;
                const r = quill.getSelection(true);
                if (PAIRS.has(v)) {
                  const [a, b] = [v[0], v[1]];
                  if (r.length) {
                    quill.insertText(r.index + r.length, b, "user");
                    quill.insertText(r.index, a, "user");
                    quill.setSelection(r.index + r.length + 2, 0, "silent");
                  } else {
                    quill.insertText(r.index, a + b, "user");
                    quill.setSelection(r.index + 1, 0, "silent");
                  }
                } else {
                  quill.deleteText(r.index, r.length, "user");
                  quill.insertText(r.index, v, "user");
                  quill.setSelection(r.index + v.length, 0, "silent");
                }
              },
              image() {
                const inp = document.createElement("input");
                inp.type = "file";
                inp.accept = "image/png,image/jpeg,image/webp";
                inp.multiple = true;
                inp.onchange = () => void insertImages(quill.getSelection(true), Array.from(inp.files ?? []));
                inp.click();
              },
              html() {
                toggles.current.html();
              },
              full() {
                toggles.current.full();
              },
            },
          },
        },
      });
      qRef.current = quill;

      // বাইরে থেকে (Word, ফেসবুক, ওয়েবসাইট) পেস্ট করা লেখার ফন্ট/রং/আকার বাদ — নিজের ফরম্যাট থাকে
      quill.clipboard.addMatcher(Node.ELEMENT_NODE, (_node: Node, delta: any) => {
        if (raw) return delta;
        for (const op of delta.ops) {
          if (!op.attributes) continue;
          for (const k of ["color", "background", "font", "size"]) delete op.attributes[k];
          if (!Object.keys(op.attributes).length) delete op.attributes;
        }
        return delta;
      });

      // টুলবারের নাম — বাংলায়
      const tb = el.querySelector(".ql-toolbar") as HTMLElement;
      const titles: Record<string, string> = {
        undo: "আগের অবস্থা (Ctrl+Z)",
        redo: "পরের অবস্থা (Ctrl+Y)",
        bold: "বোল্ড (Ctrl+B)",
        italic: "ইটালিক (Ctrl+I)",
        underline: "আন্ডারলাইন (Ctrl+U)",
        strike: "কাটা দাগ",
        direction: "ডান থেকে বাম — আরবি অনুচ্ছেদ",
        blockquote: "উদ্ধৃতি",
        "code-block": "কোড",
        hr: "আলাদা করার দাগ",
        link: "লিংক",
        image: "ছবি (আপলোড)",
        video: "ইউটিউব ভিডিও",
        clean: "ফরম্যাট মুছুন",
        html: "HTML কোড দেখুন / বদলান",
        full: "বড় পর্দায় লিখুন",
      };
      tb.querySelectorAll("button").forEach((b) => {
        const k = [...b.classList].find((c) => c.startsWith("ql-"))?.slice(3);
        if (!k) return;
        const t = k === "list" ? (b.value === "ordered" ? "নম্বর তালিকা" : "বুলেট তালিকা") : k === "indent" ? (b.value === "+1" ? "ভেতরে সরান" : "বাইরে সরান") : k === "script" ? (b.value === "sub" ? "নিচে ছোট লেখা" : "উপরে ছোট লেখা") : titles[k];
        if (t) b.title = t;
      });
      // চিহ্নের তালিকায় লেখা বসানো (Quill নিজে শুধু খালি ঘর বানায়)
      const lab = new Map(SYMBOLS);
      tb.querySelectorAll(".ql-sym .ql-picker-item").forEach((it) => {
        const v = (it as HTMLElement).dataset.value ?? "";
        it.textContent = lab.get(v) ?? v;
        if (/[؀-ۿ]/.test(v)) (it as HTMLElement).classList.add("ar");
      });
      const symLabel = tb.querySelector(".ql-sym .ql-picker-label") as HTMLElement | null;
      if (symLabel) symLabel.title = "চিহ্ন / দোয়া বসান";
      const boxLabel = tb.querySelector(".ql-box .ql-picker-label") as HTMLElement | null;
      if (boxLabel) boxLabel.title = "আয়াত / হাদীস / নোটের বক্স";

      if (initial) quill.clipboard.dangerouslyPasteHTML(initial, "silent");
      raw = false;
      const recount = () => {
        const t = quill.getText().trim();
        setCount({ w: t ? t.split(/\s+/).length : 0, c: t.replace(/\s/g, "").length });
      };
      recount();
      quill.on("text-change", (_d: unknown, _o: unknown, source: string) => {
        recount();
        if (source === "user") changeRef.current(quill.getText().trim() || quill.root.querySelector("img,iframe,hr") ? quill.root.innerHTML : "");
      });

      toggles.current.full = () => setFull((f) => !f);
      toggles.current.html = () => {
        const s = srcRef.current;
        if (s === null) return setSrc(quill.root.innerHTML);
        raw = true;
        quill.setContents([], "silent");
        quill.clipboard.dangerouslyPasteHTML(s, "user");
        raw = false;
        setSrc(null);
      };
    })();
    return () => {
      disposed = true;
      if (el) el.innerHTML = "";
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // বড় পর্দায় Esc চাপলে ফিরে আসা
  useEffect(() => {
    if (!full) return;
    const on = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    document.addEventListener("keydown", on);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", on);
      document.body.style.overflow = "";
    };
  }, [full]);

  const applySrc = () => toggles.current.html();

  return (
    <div className={`desc-wrap ${full ? "fs" : ""} ${src !== null ? "src" : ""}`}>
      <div ref={host} className="desc-editor" />
      {src !== null && (
        <div className="desc-src">
          <textarea value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} />
          <div>
            <small>HTML বদলে "প্রয়োগ করুন" চাপুন। এডিটর যেসব ট্যাগ চেনে না সেগুলো বাদ যাবে।</small>
            <button type="button" className="btn btn-sm btn-primary" onClick={applySrc}>
              প্রয়োগ করুন
            </button>
          </div>
        </div>
      )}
      <div className="desc-foot">
        {busy ? <span className="text-primary">{busy}</span> : <span>শব্দ: {count.w.toLocaleString("bn-BD")} · অক্ষর: {count.c.toLocaleString("bn-BD")}</span>}
        {full && <span>বের হতে Esc চাপুন</span>}
      </div>
    </div>
  );
}
