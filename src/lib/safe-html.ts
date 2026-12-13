/**
 * ওয়েবসাইটে দেখানোর আগে এডিটরের HTML নিরাপদ করা।
 * স্ক্রিপ্ট, ফর্ম, on…= বাদ; iframe শুধু ইউটিউবের ভিডিও হলে থাকে (পরিষ্কার করে নতুন করে বানানো)।
 * সাধারণ লেখা (HTML নেই) হলে ফাঁকা লাইন ধরে অনুচ্ছেদ।
 */
export function safeHtml(s: string | null | undefined): string {
  if (!s) return "";
  const t = s.trim();
  if (!/<[a-z][\s\S]*>/i.test(t))
    return t
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .split(/\n{2,}/)
      .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
      .join("");
  const vids: string[] = [];
  const keep = t.replace(/<\s*iframe\b([^>]*)>[\s\S]*?<\s*\/\s*iframe\s*>/gi, (_m, attrs: string) => {
    const id = /src\s*=\s*["']https?:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,20})/i.exec(attrs)?.[1];
    if (!id) return "";
    vids.push(
      `<iframe class="ql-video" src="https://www.youtube-nocookie.com/embed/${id}" title="ভিডিও" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen frameborder="0"></iframe>`,
    );
    return `\u0000V${vids.length - 1}\u0000`;
  });
  return keep
    .replace(/<\s*(script|style|iframe|object|embed|form)[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|link|meta)[^>]*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\scontenteditable\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*("|')\s*(javascript|vbscript|data:text\/html)[^"']*\2/gi, '$1="#"')
    .replace(/\u0000V(\d+)\u0000/g, (_m, i: string) => vids[Number(i)] ?? "");
}
