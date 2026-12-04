"use client";

import { RotateCw, Wrench } from "lucide-react";
import { BrandMark } from "@/components/Brand";

interface MaintenanceScreenProps {
  appName?: string;
  message?: string;
}

export default function MaintenanceScreen({
  appName = "Fasalka Live",
  message = "App-ka hadda waa la xiray si loogu sameeyo update. Fadlan dib u soo noqo waxyar kadib.",
}: MaintenanceScreenProps) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-canvas px-4">
      <div className="grid-backdrop pointer-events-none absolute inset-0" />
      <div className="animate-fade-up relative w-full max-w-[400px] text-center">
        <BrandMark size={44} className="mx-auto mb-8" />
        <div className="card p-8">
          <span className="chip mb-5 border-warn/30 bg-warn/10 text-warn">
            <Wrench className="h-3.5 w-3.5" />
            Dayactir socda
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{appName}</h1>
          <p className="mx-auto mt-3 max-w-xs text-sm leading-relaxed text-ink-2">{message}</p>
          <button
            onClick={() => window.location.reload()}
            className="btn btn-secondary mt-7 w-full"
          >
            <RotateCw className="h-4 w-4" />
            Dib u cusboonaysii
          </button>
        </div>
      </div>
    </div>
  );
}
