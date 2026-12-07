"use client";

import { useEffect, useRef } from "react";
import "quill/dist/quill.snow.css";

const UNDO = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/></svg>';
const REDO = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#444" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 15-6.7L21 13"/></svg>';

/** Quill রিচ-টেক্সট এডিটর (item_add.html-এর description ঘরের মতো টুলবার) */
export function DescEditor({ initial, onChange }: { initial: string; onChange: (html: string) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  useEffect(() => {
    let disposed = false;
    const el = host.current;
    if (!el) return;
    (async () => {
      const { default: Quill } = await import("quill");
      if (disposed || !el) return;
      const icons = Quill.import("ui/icons") as Record<string, string>;
      icons.undo = UNDO;
      icons.redo = REDO;
      el.innerHTML = "";
      const editor = document.createElement("div");
      el.appendChild(editor);
      const quill = new Quill(editor, {
        theme: "snow",
        modules: {
          history: { delay: 1000, maxStack: 100 },
          toolbar: {
            container: [
              ["undo", "redo"],
              [{ header: [false, 1, 2, 3] }],
              [{ font: [] }],
              [{ size: ["small", false, "large"] }],
              ["bold", "italic", "underline", "strike"],
              [{ color: [] }, { background: [] }],
              [{ script: "sub" }, { script: "super" }],
              [{ list: "ordered" }, { list: "bullet" }, { indent: "-1" }, { indent: "+1" }],
              [{ align: [] }],
              ["blockquote", "code-block"],
              ["link", "image"],
              ["clean"],
            ],
            handlers: {
              undo() {
                (quill.getModule("history") as { undo: () => void }).undo();
              },
              redo() {
                (quill.getModule("history") as { redo: () => void }).redo();
              },
            },
          },
        },
      });
      if (initial) quill.clipboard.dangerouslyPasteHTML(initial, "silent");
      quill.on("text-change", (_d, _o, source) => {
        if (source === "user") changeRef.current(quill.getText().trim() ? quill.root.innerHTML : "");
      });
    })();
    return () => {
      disposed = true;
      if (el) el.innerHTML = "";
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} className="desc-editor" />;
}
