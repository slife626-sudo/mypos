/** URL-এর ?ok= / ?err= থেকে বার্তা দেখায় (React নিজেই টেক্সট escape করে) */
export function Flash({ ok, err }: { ok?: string; err?: string }) {
  if (err) return <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</p>;
  if (ok) return <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{ok}</p>;
  return null;
}
