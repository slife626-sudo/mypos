/** মেনুর প্রতিটা ভাগের নিজস্ব রং: পাতার উপরের দাগ, শিরোনাম, টেবিলের মাথা, মেনু — সব এক রঙে, তাই কোথায় আছেন এক নজরে বোঝা যায় */
export type Mod = { c: string; soft: string; line: string; ink: string };
export const MODS: Record<string, Mod> = {
  home: { c: "#0d6efd", soft: "#eef4ff", line: "#cfe0ff", ink: "#1e3a8a" },
  sale: { c: "#059669", soft: "#ecfdf5", line: "#a7f3d0", ink: "#065f46" },
  purchase: { c: "#2563eb", soft: "#eff6ff", line: "#bfdbfe", ink: "#1e40af" },
  accounting: { c: "#7c3aed", soft: "#f5f3ff", line: "#ddd6fe", ink: "#5b21b6" },
  inventory: { c: "#d97706", soft: "#fffbeb", line: "#fde68a", ink: "#92400e" },
  production: { c: "#0891b2", soft: "#ecfeff", line: "#a5f3fc", ink: "#155e75" },
  report: { c: "#4f46e5", soft: "#eef2ff", line: "#c7d2fe", ink: "#3730a3" },
  config: { c: "#475569", soft: "#f1f5f9", line: "#cbd5e1", ink: "#334155" },
};
/** মেনুতে নেই এমন পাতা */
const EXTRA: [string, string][] = [
  ["/items", "inventory"],
  ["/catalog", "inventory"],
  ["/contacts", "sale"],
  ["/categories", "config"],
  ["/m/", "config"],
  ["/print", "home"],
];

/** পাতার ঠিকানা → কোন ভাগ (সবচেয়ে লম্বা মিল) */
export function modOf(path: string, groups: { key: string; hrefs: string[] }[]): string {
  let best = "home", len = 0;
  const test = (href: string, key: string) => {
    const h = href.split("?")[0];
    if (h && h.length > len && (path === h || path.startsWith(h.endsWith("/") ? h : h + "/"))) {
      best = key;
      len = h.length;
    }
  };
  for (const g of groups) for (const h of g.hrefs) test(h, g.key);
  for (const [h, k] of EXTRA) test(h, k);
  return MODS[best] ? best : "home";
}

export const modVars = (k: string) => {
  const m = MODS[k] ?? MODS.home;
  return { "--mod": m.c, "--mod-soft": m.soft, "--mod-line": m.line, "--mod-ink": m.ink } as React.CSSProperties;
};
