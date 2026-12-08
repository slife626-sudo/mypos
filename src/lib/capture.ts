/**
 * প্রিন্ট পাতার (.sheet) PNG ছবি — WhatsApp-এ ছবি হিসেবে পাঠানোর জন্য (শুধু ব্রাউজারে)।
 *
 * প্রতিটা প্রিন্ট পাতা (PrintBar) window.__erpCapture() রেজিস্টার করে, যেটা নিজের পাতার
 * প্রথম .sheet-এর ছবি data-URL হিসেবে দেয়। অন্য পাতা থেকে (তালিকা, ভাউচার পেইজ) ছবি লাগলে
 * প্রিন্ট পাতাটা লুকানো iframe-এ খুলে সেই ফাংশন ডাকা হয় — তাই ছবি হুবহু প্রিন্টের মতো,
 * বাংলা ফন্ট ও বারকোডসহ।
 */

declare global {
  interface Window {
    __erpCapture?: () => Promise<string>;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** এই পাতার .sheet → PNG data URL (PrintBar থেকে রেজিস্টার হয়) */
export async function captureSheet(): Promise<string> {
  const el = document.querySelector<HTMLElement>(".sheet");
  if (!el) throw new Error("sheet not found");
  try {
    await document.fonts?.ready;
  } catch {
    /* fonts API না থাকলে সমস্যা নেই */
  }
  await wait(250); // বারকোড আঁকা শেষ হওয়ার সময়
  const { toPng } = await import("html-to-image");
  const narrow = el.offsetWidth < 450; // ৮০ মিমি রিসিট → বেশি স্পষ্ট
  return toPng(el, {
    pixelRatio: narrow ? 3 : 2,
    backgroundColor: "#ffffff",
    cacheBust: true,
    style: { margin: "0", boxShadow: "none", minHeight: "0" },
  });
}

async function dataUrlToBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob();
}

/** url না দিলে এই পাতা; দিলে সেই প্রিন্ট পাতা লুকানো iframe-এ খুলে ছবি */
export async function captureImage(url?: string): Promise<Blob> {
  if (!url) {
    const fn = window.__erpCapture ?? captureSheet;
    return dataUrlToBlob(await fn());
  }
  const f = document.createElement("iframe");
  f.setAttribute("aria-hidden", "true");
  f.tabIndex = -1;
  // পর্দার ভেতরে কিন্তু প্রায় অদৃশ্য ও সবকিছুর পেছনে — পর্দার বাইরে রাখলে ব্রাউজার আঁকা থামিয়ে দিতে পারে
  f.style.cssText = "position:fixed;left:0;top:0;width:1000px;height:1500px;border:0;opacity:0.01;z-index:-1;pointer-events:none";
  f.src = url;
  document.body.appendChild(f);
  try {
    const started = Date.now();
    for (;;) {
      const w = f.contentWindow;
      if (w && w.document.readyState === "complete" && typeof w.__erpCapture === "function") {
        return dataUrlToBlob(await w.__erpCapture());
      }
      if (Date.now() - started > 20000) throw new Error("timeout");
      await wait(150);
    }
  } finally {
    f.remove();
  }
}

export function canShareFiles(): boolean {
  try {
    const probe = new File([new Blob(["x"], { type: "image/png" })], "x.png", { type: "image/png" });
    return typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export function canCopyImage(): boolean {
  return typeof window !== "undefined" && "ClipboardItem" in window && !!navigator.clipboard?.write;
}

export async function copyImage(blob: Blob): Promise<boolean> {
  if (!canCopyImage()) return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
    return true;
  } catch {
    return false;
  }
}

export function downloadBlob(blob: Blob, fileName: string) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 3000);
}

/** ফোন/ট্যাবলেট (আঙুলে চালানো) কিনা */
export const isTouch = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
