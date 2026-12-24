/** এই সাইটের ঠিকানা, যেমন https://sales-atturath.vercel.app */
export function originOf(h: { get(k: string): string | null }): string {
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https"}://${host}`;
}
