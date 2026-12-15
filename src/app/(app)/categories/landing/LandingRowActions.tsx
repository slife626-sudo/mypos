"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteLanding, duplicateLanding, toggleLanding } from "../landing-actions";

/** তালিকার সারির বাটন: দেখা, লিংক কপি, চালু/বন্ধ, নকল, মোছা */
export function LandingRowActions({ id, title, url, live, published, canEdit, canAdd, canDelete }: { id: number; title: string; url: string; live: boolean; published: boolean; canEdit: boolean; canAdd: boolean; canDelete: boolean }) {
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const b = "rounded border border-gray-300 px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-40";
  return (
    <span className={`inline-flex items-center gap-1 ${pending ? "opacity-50" : ""}`}>
      <a href={url} target="_blank" className={b}>
        দেখুন ↗
      </a>
      {live && (
        <button
          type="button"
          className={b}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(new URL(url, window.location.origin).href);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {
              window.prompt("লিংকটা কপি করুন", new URL(url, window.location.origin).href);
            }
          }}
        >
          {copied ? "✓ কপি হয়েছে" : "লিংক কপি"}
        </button>
      )}
      {canEdit && published && (
        <button type="button" className={b} disabled={pending} onClick={() => start(() => toggleLanding(id, !live))}>
          {live ? "বন্ধ করুন" : "চালু করুন"}
        </button>
      )}
      {canAdd && (
        <button type="button" className={b} disabled={pending} onClick={() => start(() => duplicateLanding(id))}>
          নকল
        </button>
      )}
      {canEdit && (
        <Link href={`/categories/landing/${id}`} className="rounded border border-blue-300 px-2 py-1 text-xs text-blue-700 hover:bg-blue-50">
          ✎ সাজান
        </Link>
      )}
      {canDelete && (
        <button
          type="button"
          className="rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
          disabled={pending}
          onClick={() => window.confirm(`"${title}" পেইজটা একেবারে মুছে ফেলবেন? আর ফেরত আনা যাবে না।`) && start(() => deleteLanding(id))}
          aria-label={`${title} মুছুন`}
        >
          🗑
        </button>
      )}
    </span>
  );
}
