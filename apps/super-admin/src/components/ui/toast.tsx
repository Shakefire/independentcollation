"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import {
  CheckCircle2Icon,
  AlertTriangleIcon,
  InfoIcon,
  XCircleIcon,
  XIcon,
} from "@/components/icons/lucide-toast";

export type ToastTone = "success" | "error" | "warning" | "info";

type Toast = {
  id: number;
  tone: ToastTone;
  message: string;
  sticky?: boolean;
};

type ToastApi = {
  showToast: (tone: ToastTone, message: string, options?: { sticky?: boolean }) => void;
  showSuccess: (message: string) => void;
  showError: (message: string) => void;
  showWarning: (message: string) => void;
  showInfo: (message: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

const toneStyles: Record<ToastTone, { border: string; label: string; labelClass: string }> = {
  success: { border: "border-l-success", label: "Success", labelClass: "text-success" },
  error: { border: "border-l-danger", label: "Error", labelClass: "text-danger" },
  warning: { border: "border-l-warning", label: "Warning", labelClass: "text-warning" },
  info: { border: "border-l-pine", label: "Info", labelClass: "text-pine" },
};

function ToastIcon({ tone }: { tone: ToastTone }) {
  const className = `size-[18px] shrink-0 ${toneStyles[tone].labelClass}`;
  if (tone === "success") return <CheckCircle2Icon className={className} size={18} />;
  if (tone === "error") return <XCircleIcon className={className} size={18} />;
  if (tone === "warning") return <AlertTriangleIcon className={className} size={18} />;
  return <InfoIcon className={className} size={18} />;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback((tone: ToastTone, message: string, options?: { sticky?: boolean }) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const sticky = options?.sticky ?? tone === "error";
    setToasts((current) => [...current, { id, tone, message, sticky }]);
    if (!sticky) {
      const duration = tone === "warning" ? 5000 : 3200;
      window.setTimeout(() => dismiss(id), duration);
    }
  }, [dismiss]);

  const value = useMemo<ToastApi>(
    () => ({
      showToast,
      showSuccess: (message) => showToast("success", message),
      showError: (message) => showToast("error", message, { sticky: true }),
      showWarning: (message) => showToast("warning", message),
      showInfo: (message) => showToast("info", message),
    }),
    [showToast],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed right-3 top-3 z-[60] flex w-[min(100%-1.5rem,22rem)] flex-col gap-2 sm:right-4 sm:top-4"
        aria-live="polite"
        aria-relevant="additions"
      >
        {toasts.map((toast) => {
          const style = toneStyles[toast.tone];
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex gap-3 border border-line border-l-4 bg-white px-3 py-3 text-sm text-ink shadow-sm ${style.border}`}
              role={toast.tone === "error" ? "alert" : "status"}
            >
              <ToastIcon tone={toast.tone} />
              <div className="min-w-0 flex-1">
                <p className={`text-xs font-semibold uppercase tracking-wide ${style.labelClass}`}>
                  {style.label}
                </p>
                <p className="mt-0.5 leading-5">{toast.message}</p>
              </div>
              <button
                type="button"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded text-muted hover:bg-[#f3f4f6] hover:text-ink"
                aria-label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
              >
                <XIcon size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider.");
  return context;
}

/** @deprecated Prefer useToast().showSuccess — kept for existing call sites. */
export function useSuccessToast() {
  const { showSuccess, showError, showWarning, showInfo } = useToast();
  return { showSuccess, showError, showWarning, showInfo };
}
