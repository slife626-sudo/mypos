/** ছোট স্পার্কলাইন (KPI কার্ডের কোণে) */
export function Spark({ data, color = "#257de0" }: { data: number[]; color?: string }) {
  if (data.length < 2) return null;
  const w = 84, h = 28;
  const mx = Math.max(...data), mn = Math.min(...data), rg = mx - mn || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * (w - 4) + 2, h - 3 - ((v - mn) / rg) * (h - 6)]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join("");
  const last = pts[pts.length - 1];
  return (
    <svg width={w} height={h} className="flex-none" aria-hidden>
      <path d={d + `L${last[0]},${h}L2,${h}Z`} fill={color} opacity={0.1} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </svg>
  );
}
