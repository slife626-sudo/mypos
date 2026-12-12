"use client";

import { ShareLink } from "@/components/ShareLink";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { moveCategory, toggleCategory } from "./actions";

export type TreeRow = {
  id: number;
  parentId: number | null;
  name: string;
  nameBn: string | null;
  slug: string | null;
  img: string | null;
  active: boolean;
  featured: boolean;
  direct: number;
  total: number;
  depth: number;
  path: string;
  kids: number;
};

const label = (r: TreeRow) => r.nameBn?.trim() || r.name;
const COLORS = ["#2563eb", "#7c3aed", "#0891b2", "#059669", "#d97706", "#db2777"];
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** ক্যাটাগরি গাছ — খোঁজা (মিল + তার উপরের ধাপগুলো দেখায়), খোলা/বন্ধ, ক্রম বদল, সক্রিয়/নিষ্ক্রিয় */
export function CategoryTree({ rows, lang, canEdit, shopUrl = "/shop" }: { rows: TreeRow[]; lang: "bn" | "en"; canEdit: boolean; shopUrl?: string }) {
  const bn = lang === "bn";
  const [view, setView] = useState<"tree" | "flat">("tree");
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"all" | "active" | "inactive" | "empty" | "featured">("all");
  // প্রথমে মূল ক্যাটাগরিগুলো খোলা (দুই ধাপ দেখা যায়)
  const [open, setOpen] = useState<Set<number>>(() => new Set(rows.filter((r) => r.depth < 1 && r.kids).map((r) => r.id)));
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<number | null>(null);

  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const ancestors = (r: TreeRow) => {
    const out: number[] = [];
    let p = r.parentId;
    while (p !== null) {
      out.push(p);
      p = byId.get(p)?.parentId ?? null;
    }
    return out;
  };

  const filterOn = norm(q) !== "" || show !== "all";
  // ফিল্টারে মেলা সারি + তাদের পূর্বপুরুষ (গাছে পথ বোঝার জন্য)
  const { match, visibleIds } = useMemo(() => {
    const nq = norm(q);
    const match = new Set<number>();
    for (const r of rows) {
      const okQ = !nq || norm(`${r.name} ${r.nameBn ?? ""} ${r.slug ?? ""}`).includes(nq);
      const okS =
        show === "all" ||
        (show === "active" && r.active) ||
        (show === "inactive" && !r.active) ||
        (show === "empty" && r.total === 0) ||
        (show === "featured" && r.featured);
      if (okQ && okS) match.add(r.id);
    }
    const visibleIds = new Set<number>(match);
    for (const id of match) {
      let p = byId.get(id)?.parentId ?? null;
      while (p !== null) {
        visibleIds.add(p);
        p = byId.get(p)?.parentId ?? null;
      }
    }
    return { match, visibleIds };
  }, [rows, q, show, byId]);

  const treeRows = rows.filter((r) => {
    if (filterOn) return visibleIds.has(r.id);
    return ancestors(r).every((a) => open.has(a));
  });
  const flatRows = rows.filter((r) => !filterOn || match.has(r.id));
  const list = view === "tree" ? treeRows : flatRows;

  const toggle = (id: number) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const run = (id: number, f: () => Promise<unknown>) => {
    setBusy(id);
    start(async () => {
      await f();
      setBusy(null);
    });
  };
  const hl = (text: string) => {
    const nq = q.trim();
    if (!nq) return text;
    const i = text.toLowerCase().indexOf(nq.toLowerCase());
    if (i < 0) return text;
    return (
      <>
        {text.slice(0, i)}
        <mark className="rounded bg-yellow-200 px-0.5">{text.slice(i, i + nq.length)}</mark>
        {text.slice(i + nq.length)}
      </>
    );
  };

  const FILTERS: [typeof show, string][] = [
    ["all", bn ? "সব" : "All"],
    ["active", bn ? "সক্রিয়" : "Active"],
    ["inactive", bn ? "নিষ্ক্রিয়" : "Inactive"],
    ["empty", bn ? "খালি" : "Empty"],
    ["featured", bn ? "⭐ ফিচার্ড" : "⭐ Featured"],
  ];

  return (
    <div className="card p-0">
      {/* টুলবার */}
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2.5">
        <div className="inline-flex overflow-hidden rounded-lg border">
          {(["tree", "flat"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`px-3 py-1.5 text-sm ${view === v ? "bg-brand font-semibold text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}
            >
              {v === "tree" ? (bn ? "🌳 গাছ" : "🌳 Tree") : bn ? "☰ তালিকা" : "☰ Flat list"}
            </button>
          ))}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={bn ? "নাম বা স্লাগ দিয়ে খুঁজুন…" : "Search name or slug…"}
          className="input w-64"
          autoFocus
        />
        <div className="flex flex-wrap gap-1">
          {FILTERS.map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setShow(k)}
              className={`rounded-full border px-2.5 py-1 text-xs ${show === k ? "border-brand bg-brand/10 font-semibold text-brand" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}
            >
              {l}
            </button>
          ))}
        </div>
        {view === "tree" && !filterOn && (
          <div className="ml-auto flex gap-1 text-xs">
            <button type="button" className="btn-outline px-2 py-1 text-xs" onClick={() => setOpen(new Set(rows.filter((r) => r.kids).map((r) => r.id)))}>
              ⊞ {bn ? "সব খুলুন" : "Expand all"}
            </button>
            <button type="button" className="btn-outline px-2 py-1 text-xs" onClick={() => setOpen(new Set())}>
              ⊟ {bn ? "সব বন্ধ" : "Collapse all"}
            </button>
          </div>
        )}
        {filterOn && (
          <span className="ml-auto text-xs text-gray-500">
            {match.size} {bn ? "টি মিলেছে" : "matched"}
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th>{view === "tree" ? (bn ? "ক্যাটাগরি" : "Category") : bn ? "পূর্ণ পথ" : "Full path"}</th>
              <th>{bn ? "স্লাগ" : "Slug"}</th>
              <th className="text-right" title={bn ? "এই ক্যাটাগরিতে সরাসরি" : "Directly here"}>
                {bn ? "নিজের বই" : "Own"}
              </th>
              <th className="text-right" title={bn ? "সাব-ক্যাটাগরিসহ" : "Incl. sub-categories"}>
                {bn ? "মোট বই" : "Total"}
              </th>
              <th>{bn ? "অবস্থা" : "Status"}</th>
              {canEdit && <th className="text-right">{bn ? "কাজ" : "Actions"}</th>}
            </tr>
          </thead>
          <tbody className={pending ? "opacity-70" : ""}>
            {list.length === 0 && (
              <tr>
                <td colSpan={6} className="py-10 text-center text-gray-500">
                  {rows.length === 0 ? (bn ? "এখনো কোনো ক্যাটাগরি নেই — উপরের বাটন দিয়ে শুরু করুন" : "No categories yet") : bn ? "কিছু মেলেনি" : "Nothing matched"}
                </td>
              </tr>
            )}
            {list.map((r) => {
              const isOpen = filterOn || open.has(r.id);
              const dim = filterOn && !match.has(r.id);
              const color = COLORS[r.depth % COLORS.length];
              const sibs = rows.filter((x) => x.parentId === r.parentId);
              const pos = sibs.findIndex((x) => x.id === r.id);
              return (
                <tr key={r.id} className={`${dim ? "opacity-50" : ""} ${!r.active ? "bg-gray-50" : "hover:bg-blue-50/40"}`}>
                  <td className="min-w-[18rem]">
                    <div className="flex items-center gap-1.5" style={view === "tree" ? { paddingLeft: r.depth * 22 } : undefined}>
                      {view === "tree" &&
                        (r.kids ? (
                          <button
                            type="button"
                            onClick={() => toggle(r.id)}
                            disabled={filterOn}
                            className="flex h-5 w-5 flex-none items-center justify-center rounded text-xs text-gray-500 hover:bg-gray-200"
                            title={isOpen ? (bn ? "বন্ধ করুন" : "Collapse") : bn ? "খুলুন" : "Expand"}
                          >
                            {isOpen ? "▾" : "▸"}
                          </button>
                        ) : (
                          <span className="w-5 flex-none text-center text-gray-300">·</span>
                        ))}
                      {r.img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.img} alt="" className="h-7 w-7 flex-none rounded-md border object-cover" />
                      ) : (
                        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-md text-xs font-bold text-white" style={{ background: color }}>
                          {label(r).slice(0, 1)}
                        </span>
                      )}
                      <div className="min-w-0">
                        <Link href={`/categories/${r.id}`} className={`font-medium hover:text-brand hover:underline ${!r.active ? "text-gray-500 line-through" : ""}`}>
                          {view === "flat" ? hl(r.path) : hl(label(r))}
                        </Link>
                        {r.featured && <span className="ml-1" title={bn ? "ফিচার্ড" : "Featured"}>⭐</span>}
                        {view === "tree" && r.nameBn && r.name !== r.nameBn && <span className="ml-1.5 text-xs text-gray-400">{hl(r.name)}</span>}
                        {view === "tree" && r.kids > 0 && (
                          <span className="ml-1.5 rounded bg-gray-100 px-1.5 text-[10px] text-gray-500">
                            {r.kids} {bn ? "সাব" : "sub"}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="font-mono text-xs text-gray-500">{r.slug ? hl(r.slug) : ""}</td>
                  <td className="text-right tabular-nums">
                    {r.direct ? (
                      <span className="text-gray-700">{r.direct}</span>
                    ) : (
                      <span className="text-gray-300">0</span>
                    )}
                  </td>
                  <td className="text-right">
                    {r.total ? (
                      <Link href={`/items?category_id=${r.id}`} className="inline-block min-w-[2.5rem] rounded-full bg-blue-50 px-2 py-0.5 text-center text-xs font-semibold text-blue-700 tabular-nums hover:bg-blue-100" title={bn ? "বইয়ের তালিকা" : "List books"}>
                        {r.total}
                      </Link>
                    ) : (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700">{bn ? "খালি" : "empty"}</span>
                    )}
                  </td>
                  <td>
                    {canEdit ? (
                      <button
                        type="button"
                        disabled={busy === r.id}
                        onClick={() => {
                          const kids = r.kids > 0 && confirm(bn ? "সাব-ক্যাটাগরিগুলোও একসাথে বদলাবেন?" : "Also apply to sub-categories?");
                          run(r.id, () => toggleCategory(r.id, !r.active, Boolean(kids)));
                        }}
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.active ? "bg-green-100 text-green-700 hover:bg-green-200" : "bg-red-100 text-red-700 hover:bg-red-200"}`}
                        title={bn ? "ক্লিক করে বদলান" : "Click to toggle"}
                      >
                        {r.active ? (bn ? "সক্রিয়" : "Active") : bn ? "নিষ্ক্রিয়" : "Inactive"}
                      </button>
                    ) : (
                      <span className={`text-xs ${r.active ? "text-green-700" : "text-red-700"}`}>{r.active ? (bn ? "সক্রিয়" : "Active") : bn ? "নিষ্ক্রিয়" : "Inactive"}</span>
                    )}
                  </td>
                  {canEdit && (
                    <td className="text-right whitespace-nowrap">
                      {view === "tree" && !filterOn && (
                        <>
                          <button
                            type="button"
                            disabled={pos <= 0 || busy === r.id}
                            onClick={() => run(r.id, () => moveCategory(r.id, "up"))}
                            className="h-7 w-7 rounded border text-xs text-gray-600 hover:bg-gray-100 disabled:opacity-30"
                            title={bn ? "উপরে" : "Move up"}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={pos < 0 || pos >= sibs.length - 1 || busy === r.id}
                            onClick={() => run(r.id, () => moveCategory(r.id, "down"))}
                            className="ml-1 h-7 w-7 rounded border text-xs text-gray-600 hover:bg-gray-100 disabled:opacity-30"
                            title={bn ? "নিচে" : "Move down"}
                          >
                            ↓
                          </button>
                        </>
                      )}
                      {r.slug && r.active && (
                        <span className="ml-1">
                          <ShareLink url={`${shopUrl}/category/${r.slug}`} title={label(r)} label={bn ? "লিংক" : "Link"} />
                        </span>
                      )}
                      <Link href={`/categories/new?parent=${r.id}`} className="ml-1 inline-block rounded border border-green-300 px-2 py-1 text-xs text-green-700 hover:bg-green-50" title={bn ? "এর ভেতরে নতুন সাব-ক্যাটাগরি" : "Add sub-category"}>
                        ＋ {bn ? "সাব" : "Sub"}
                      </Link>
                      <Link href={`/categories/${r.id}`} className="ml-1 inline-block rounded border border-blue-300 px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">
                        ✎ {bn ? "এডিট" : "Edit"}
                      </Link>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
