"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PoliticalPartyDto, PoliticalPartyStatus } from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { TextareaField } from "@/components/ui/textarea-field";
import { useSuccessToast } from "@/components/ui/success-toast";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";

export function CreatePartyPage() {
  const router = useRouter();
  const { showSuccess } = useSuccessToast();
  const [name, setName] = useState("");
  const [acronym, setAcronym] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<PoliticalPartyStatus>("ACTIVE");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function validate() {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "Enter the party name.";
    if (!acronym.trim()) next.acronym = "Enter an acronym.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit() {
    if (!validate() || pending) return;
    setPending(true);
    setFormError(null);
    try {
      const party = await adminApi<PoliticalPartyDto>("parties", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          acronym: acronym.trim(),
          description: description.trim() || null,
          status,
        }),
      });
      showSuccess(`Party ${party.acronym} registered.`);
      router.push(`/dashboard/parties/${party.id}`);
    } catch (err) {
      setFormError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Register party"
        description="Party records are used across contests and result collation."
      />

      <div className="max-w-2xl space-y-4 border border-line bg-white p-4">
        <Input
          label="Full name"
          value={name}
          error={errors.name}
          onChange={(event) => setName(event.target.value)}
        />
        <Input
          label="Acronym"
          value={acronym}
          error={errors.acronym}
          onChange={(event) => setAcronym(event.target.value)}
          placeholder="e.g. PTA"
        />
        <TextareaField
          label="Description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <SelectField
          label="Status"
          value={status}
          onChange={(event) => setStatus(event.target.value as PoliticalPartyStatus)}
          options={[
            { value: "ACTIVE", label: "Active" },
            { value: "INACTIVE", label: "Inactive" },
          ]}
        />
        {formError ? (
          <p className="text-sm text-danger" role="alert">
            {formError}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void onSubmit()} disabled={pending}>
            {pending ? "Saving..." : "Save party"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.push("/dashboard/parties")}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
