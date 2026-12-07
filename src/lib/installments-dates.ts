/** কিস্তির তারিখ: মাসিক হলে প্রতি মাসের একই দিন (মাস ছোট হলে শেষ দিন), সাপ্তাহিক হলে ৭ দিন পরপর */
export function scheduleDates(first: string, count: number, interval: "monthly" | "weekly"): string[] {
  const [y, m, d] = first.split("-").map(Number);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let dt: Date;
    if (interval === "weekly") dt = new Date(Date.UTC(y, m - 1, d + 7 * i));
    else {
      const last = new Date(Date.UTC(y, m - 1 + i + 1, 0)).getUTCDate();
      dt = new Date(Date.UTC(y, m - 1 + i, Math.min(d, last)));
    }
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}
