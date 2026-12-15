/** ওয়েবসাইটের ঠিকানা: নিজের ডোমেইন থাকলে সেটা, না হলে ERP-র ভেতরের /shop */
export function shopUrlOf(): string {
  const host = (process.env.SHOP_HOSTS ?? "").split(",")[0]?.trim();
  return host ? `https://${host}` : "/shop";
}
