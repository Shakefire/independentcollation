"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function SignOutButton() {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      if (process.env.NEXT_PUBLIC_UI_ONLY !== "1") {
        await fetch("/api/session", { method: "DELETE" });
      }
      window.location.assign("/login");
    } finally {
      setPending(false);
      setOpen(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="border-white/30 bg-white/10 text-white hover:bg-white/20"
        onClick={() => setOpen(true)}
        disabled={pending}
      >
        {pending ? "Signing out..." : "Log out"}
      </Button>
      <ConfirmDialog
        open={open}
        title="Sign out"
        message="Sign out of the Super Admin console? You will need to sign in again to continue."
        cancelLabel="Cancel"
        confirmLabel={pending ? "Signing out..." : "Log out"}
        onCancel={() => {
          if (!pending) setOpen(false);
        }}
        onConfirm={() => {
          void signOut();
        }}
      />
    </>
  );
}
