"use client";

import { useRef } from "react";
import { useFormStatus } from "react-dom";

type L = { username: string; password: string; login: string; wait: string };

/** লগইন ফর্ম: ইউজারনেমে Enter → পাসওয়ার্ডে যায়; পাসওয়ার্ডে Enter → লগইন; চলাকালীন "লগইন হচ্ছে…" */
export function LoginForm({ action, labels }: { action: (fd: FormData) => Promise<void>; labels: L }) {
  const pass = useRef<HTMLInputElement>(null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="username">
          {labels.username}
        </label>
        <input
          id="username"
          name="username"
          className="input"
          autoComplete="username"
          autoCapitalize="none"
          required
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter" && pass.current && !pass.current.value) {
              e.preventDefault();
              pass.current.focus();
            }
          }}
        />
      </div>
      <div>
        <label className="label" htmlFor="password">
          {labels.password}
        </label>
        <input ref={pass} id="password" name="password" type="password" className="input" autoComplete="current-password" required />
      </div>
      <Submit labels={labels} />
    </form>
  );
}

function Submit({ labels }: { labels: L }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn-primary w-full justify-center py-2 disabled:opacity-70">
      {pending ? (
        <>
          <span className="mr-2 inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent align-[-2px]" />
          {labels.wait}
        </>
      ) : (
        labels.login
      )}
    </button>
  );
}
