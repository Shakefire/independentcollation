"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./button";
import { useToast } from "./toast";

export function TemporaryPasswordDialog({
  open,
  userLabel,
  password,
  onClose,
}: {
  open: boolean;
  userLabel: string;
  password: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const { showSuccess, showError } = useToast();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setVisible(false);
      setCopied(false);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  if (!open) return null;

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      showSuccess("Temporary password copied.");
    } catch {
      showError("Unable to copy the temporary password. Copy it manually.");
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="w-[min(100%,28rem)] rounded border border-line bg-white p-0 text-ink shadow-none backdrop:bg-black/35"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <div className="px-5 py-5">
        <h2 id={titleId} className="text-lg font-semibold">
          Temporary password generated
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          A new temporary password has been generated for {userLabel}. Share it securely with them. The user should
          change this password at their next login.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <label className="text-sm font-semibold text-ink" htmlFor="temp-password-field">
            Temporary password
          </label>
          <div className="flex gap-2">
            <input
              id="temp-password-field"
              readOnly
              value={password}
              type={visible ? "text" : "password"}
              className="min-h-11 w-full rounded border border-line bg-[#fafafa] px-3 font-mono text-[15px]"
            />
            <Button type="button" variant="secondary" onClick={() => setVisible((value) => !value)}>
              {visible ? "Hide" : "Show"}
            </Button>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => void copyPassword()}>
            {copied ? "Copied" : "Copy Password"}
          </Button>
          <Button type="button" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </dialog>
  );
}

export function generateTemporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@$";
  return Array.from({ length: 12 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}
