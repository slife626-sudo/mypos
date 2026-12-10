/** প্রিন্টের মাথায় কোম্পানির লোগো (থাকলে) — রসিদে ছোট, A4-এ বড় */
export function CoLogo({ src, h = 48, center = true }: { src: string | null | undefined; h?: number; center?: boolean }) {
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" style={{ height: h, width: "auto", maxWidth: "70%", objectFit: "contain", display: "block", margin: center ? "0 auto 4px" : "0 0 4px" }} />
  );
}
