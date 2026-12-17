"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { makeKey } from "./actions";
import { appsScript } from "./script";

type W = { text: string; days: number; mb: string; big: boolean; by?: string } | undefined;
const bn = (n: number) => n.toLocaleString("bn-BD");

export function BackupPanel({ hand, drive, linked }: { hand: W; drive: W; linked: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const [making, start] = useTransition();

  const download = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/backup", { cache: "no-store" });
      if (!r.ok || r.headers.get("content-type") !== "application/zip") throw new Error(r.status === 403 || r.redirected ? "আবার লগইন করে চেষ্টা করুন" : "সার্ভার ব্যাকআপ বানাতে পারেনি। একটু পরে আবার চেষ্টা করুন।");
      const b = await r.blob();
      if (b.size !== Number(r.headers.get("x-backup-bytes"))) throw new Error("ফাইল পুরো আসেনি, আবার চেষ্টা করুন");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = r.headers.get("x-backup-name") ?? "erp-backup.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      setMsg({ ok: true, t: `${a.download} নেমেছে। Downloads ফোল্ডারে দেখুন।` });
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, t: e instanceof TypeError ? "ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন" : (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const connect = () => {
    if (linked && !window.confirm("নতুন লেখা বানালে আগেরটা আর কাজ করবে না। Google-এ নতুনটা পেস্ট করতে হবে। বানাবেন?")) return;
    start(async () => {
      const r = await makeKey().catch(() => ({ error: "হয়নি, আবার চেষ্টা করুন", key: undefined }));
      setErr(r.error ?? "");
      setCopied(false);
      if (r.key) setCode(appsScript(window.location.origin, r.key));
    });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      (document.getElementById("gcode") as HTMLTextAreaElement | null)?.select();
      document.execCommand("copy");
    }
    setCopied(true);
  };
  const late = linked && (!drive || drive.days > 9);

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-xl font-bold">ব্যাকআপ</h1>

      <section className="card space-y-3">
        <div>
          <h2 className="font-bold">হাতে নামান</h2>
          <p className="text-sm text-gray-600">এই মুহূর্তের সব হিসাব একটা ZIP ফাইলে নামবে: পড়ার জন্য Excel, আর সিস্টেম ফেরানোর জন্য পুরো ডাটা।</p>
        </div>
        <button type="button" onClick={download} disabled={busy} className="btn-primary px-5 py-2.5 disabled:opacity-60">
          {busy ? "তৈরি হচ্ছে, একটু অপেক্ষা করুন…" : "ব্যাকআপ নামান"}
        </button>
        {msg && (
          <p role="status" className={`text-sm ${msg.ok ? "text-green-800" : "text-red-700"}`}>
            {msg.t}
          </p>
        )}
        <p className="text-sm text-gray-700">{hand ? `শেষ নামিয়েছেন: ${hand.text} (${hand.mb} MB${hand.by ? `, ${hand.by}` : ""})` : "এখনো একবারও নামানো হয়নি।"}</p>
        <p className="text-sm text-gray-600">ফাইলে সব কাস্টমার ও হিসাবের তথ্য থাকে, কারও সাথে শেয়ার করবেন না। বইয়ের ছবি এতে নেই।</p>
      </section>

      <section className="card space-y-3">
        <div>
          <h2 className="font-bold">প্রতি সপ্তাহে Google Drive-এ</h2>
          <p className="text-sm text-gray-600">প্রতি শুক্রবার ভোরে নিজে জমা হবে। শেষ ১২টা থাকে, আর পুরোনো প্রতি মাসের একটা করে।</p>
        </div>
        <p id="drive-st" className={`rounded-lg border p-3 text-sm ${drive && !late ? "border-green-200 bg-green-50 text-green-900" : linked ? "border-amber-200 bg-amber-50 text-amber-900" : "border-gray-200 bg-gray-50 text-gray-700"}`}>
          {drive
            ? `শেষ জমা হয়েছে: ${drive.text} (${drive.mb} MB)${late ? `। ${bn(drive.days)} দিন নতুন ব্যাকআপ জমা হয়নি, Google-এর ইমেইল দেখুন।` : ""}`
            : linked
              ? "লেখা বানানো হয়েছে, কিন্তু Drive-এ এখনো কিছু জমা হয়নি। নিচের ধাপগুলো শেষ করুন।"
              : "এখনো সংযোগ দেওয়া হয়নি।"}
        </p>
        {drive?.big && <p className="text-sm text-amber-800">ফাইল বড় হয়ে যাচ্ছে। ৫০ MB পার হলে Google আর নিতে পারবে না, তার আগে ব্যবস্থা বদলাতে হবে।</p>}
        {!code && (
          <button type="button" onClick={connect} disabled={making} className={linked ? "btn-outline" : "btn-primary px-5 py-2.5"}>
            {making ? "হচ্ছে…" : linked ? "নতুন করে সংযোগ দিন" : "Drive সংযোগ দিন"}
          </button>
        )}
        {err && <p className="text-sm text-red-700">{err}</p>}
        {code && (
          <ol className="list-decimal space-y-3 pl-5 text-sm">
            <li>
              এই লেখাটা কপি করুন। এতে গোপন চাবি আছে, তাই কাউকে পাঠাবেন না। পাতা বন্ধ করলে এটা আর দেখা যাবে না।
              <textarea id="gcode" readOnly value={code} rows={5} className="input mt-2 font-mono text-xs" aria-label="Google-এ পেস্ট করার লেখা" />
              <button type="button" onClick={copy} className="btn-primary mt-2">
                {copied ? "কপি হয়েছে" : "কপি করুন"}
              </button>
            </li>
            <li>
              <a href="https://script.google.com/home/projects/create" target="_blank" rel="noreferrer" className="font-semibold text-brand underline">
                Google Apps Script খুলুন
              </a>
              । যে Google অ্যাকাউন্টের Drive-এ রাখতে চান সেটায় লগইন থাকতে হবে।
            </li>
            <li>সেখানে যা লেখা আছে সব মুছে আপনার কপি করা লেখাটা পেস্ট করুন।</li>
            <li>
              উপরের <b>সেভ</b> চিহ্ন চাপুন, তারপর <b>Run</b> চাপুন। পাশের ঘরে <b>shuruKorun</b> লেখা থাকতে হবে।
            </li>
            <li>
              অনুমতি চাইলে <b>Review permissions</b> চেপে নিজের অ্যাকাউন্ট বাছুন। &quot;Google hasn&apos;t verified this app&quot; এলে <b>Advanced</b>, তারপর <b>Go to … (unsafe)</b>, তারপর <b>Allow</b>। লেখাটা আপনার নিজের অ্যাকাউন্টে, তাই এটা দেখায়।
            </li>
            <li>
              এক মিনিট পরে{" "}
              <button type="button" onClick={() => router.refresh()} className="font-semibold text-brand underline">
                এখানে চাপুন
              </button>
              । উপরে সবুজ ঘরে &quot;শেষ জমা হয়েছে&quot; এলে কাজ শেষ।
            </li>
          </ol>
        )}
      </section>
    </div>
  );
}
