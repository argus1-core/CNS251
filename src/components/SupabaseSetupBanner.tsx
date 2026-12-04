"use client";

import { Database } from "lucide-react";

export default function SupabaseSetupBanner() {
  const code = "rounded-md border border-line-strong bg-canvas px-1.5 py-0.5 font-mono text-[12px] text-ink";
  return (
    <div className="mb-6 flex items-start gap-3 rounded-xl border border-warn/25 bg-warn/[0.06] p-4 text-sm">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-warn/15 text-warn">
        <Database className="h-4 w-4" />
      </span>
      <div>
        <p className="font-medium text-ink">Database-ka weli lama xirin</p>
        <p className="mt-1 leading-relaxed text-ink-2">
          Ku shub <code className={code}>supabase_schema.sql</code> gudaha Supabase SQL Editor, kadibna ku dar{" "}
          <code className={code}>NEXT_PUBLIC_SUPABASE_URL</code> iyo{" "}
          <code className={code}>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> faylka{" "}
          <code className={code}>.env.local</code>.
        </p>
      </div>
    </div>
  );
}
