"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  CoverageLevel,
  CreateElectionRequest,
  ElectionDto,
  ElectionType,
  PoliticalPartyList,
} from "@election/api-contracts";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { TextareaField } from "@/components/ui/textarea-field";
import { useToast } from "@/components/ui/toast";
import {
  defaultContestsByType,
  ELECTION_TYPES,
  isElectionType,
  suggestedCoverageByType,
  type ContestDraft,
} from "@/data/election-types";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { useGeoCascade } from "@/lib/use-geo-cascade";

function newContest(partial?: Partial<ContestDraft>): ContestDraft {
  return {
    id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    position: "",
    constituency: "",
    partyIds: [],
    ...partial,
  };
}

export function CreateElectionPage() {
  const router = useRouter();
  const { showSuccess, showError } = useToast();
  const [step, setStep] = useState<"form" | "review">("form");
  const [name, setName] = useState("");
  const [type, setType] = useState<ElectionType | "">("");
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [coverageLevel, setCoverageLevel] = useState<CoverageLevel>("national");
  const [selectedStateIds, setSelectedStateIds] = useState<string[]>([]);
  const [contestRows, setContestRows] = useState<ContestDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [parties, setParties] = useState<PoliticalPartyList["items"]>([]);

  const geo = useGeoCascade({ stateId: "", lgaId: "", wardId: "" });
  const activeParties = useMemo(
    () => parties.filter((party) => party.status === "ACTIVE"),
    [parties],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await adminApi<PoliticalPartyList>("parties?status=ACTIVE&page=1&pageSize=100");
        if (!cancelled) setParties(list.items);
      } catch (err) {
        if (!cancelled) showError(adminErrorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount
  }, []);

  function applyTypeDefaults(nextType: ElectionType) {
    setCoverageLevel(suggestedCoverageByType[nextType]);
    setSelectedStateIds([]);
    setContestRows(
      defaultContestsByType[nextType].map((item) =>
        newContest({ name: item.name, position: item.position }),
      ),
    );
  }

  function validate() {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "Enter the election name.";
    if (!type) next.type = "Select an election type.";
    if (!date) next.date = "Select the election date.";
    if (coverageLevel === "state" && selectedStateIds.length === 0) {
      next.coverage = "Select at least one state.";
    }
    if (coverageLevel !== "national" && coverageLevel !== "state") {
      next.coverage =
        "This form currently supports national or state coverage. Use election detail to refine after create, or choose national/state.";
    }
    if (contestRows.length === 0) next.contests = "Add at least one contest.";
    contestRows.forEach((contest, index) => {
      if (!contest.name.trim()) next[`contest-name-${index}`] = "Enter a contest name.";
      if (!contest.position.trim()) next[`contest-position-${index}`] = "Enter the position.";
      if (contest.partyIds.length === 0) {
        next[`contest-parties-${index}`] = "Select at least one participating party.";
      }
    });
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function goToReview() {
    if (!validate()) {
      showError("Correct the highlighted fields before reviewing.");
      return;
    }
    setStep("review");
  }

  async function onCreate() {
    if (!validate() || !type || pending) return;
    setPending(true);
    try {
      const body: CreateElectionRequest = {
        name: name.trim(),
        electionType: type,
        electionDate: date,
        description: description.trim() || null,
        coverageLevel,
        coverage:
          coverageLevel === "state"
            ? selectedStateIds.map((geoId) => ({ geoType: "state" as const, geoId }))
            : [],
        contests: contestRows.map((contest, index) => ({
          name: contest.name.trim(),
          position: contest.position.trim(),
          constituency: contest.constituency.trim() || null,
          scopeLevel: coverageLevel === "national" ? "national" : "state",
          sortOrder: index,
          partyIds: contest.partyIds,
          coverage:
            coverageLevel === "state"
              ? selectedStateIds.map((geoId) => ({ geoType: "state" as const, geoId }))
              : [],
        })),
      };
      const election = await adminApi<ElectionDto>("elections", {
        method: "POST",
        body: JSON.stringify(body),
      });
      showSuccess("Election created successfully.");
      router.push(`/dashboard/elections/${election.id}`);
    } catch (err) {
      showError(adminErrorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (step === "review") {
    return (
      <div>
        <PageHeader
          title="Review election"
          description="Confirm the complete election configuration before creation."
        />
        <div className="mx-auto max-w-3xl space-y-4">
          <section className="border border-line p-4 text-sm">
            <p>
              <span className="text-muted">Name:</span>{" "}
              <span className="font-semibold">{name}</span>
            </p>
            <p className="mt-2">
              <span className="text-muted">Type:</span> {type}
            </p>
            <p className="mt-2">
              <span className="text-muted">Date:</span> {date}
            </p>
            <p className="mt-2">
              <span className="text-muted">Coverage:</span> {coverageLevel}
              {coverageLevel === "state"
                ? ` · ${selectedStateIds.length} state(s)`
                : ""}
            </p>
            <p className="mt-2">
              <span className="text-muted">Contests:</span> {contestRows.length}
            </p>
          </section>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep("form")} disabled={pending}>
              Back to edit
            </Button>
            <Button type="button" onClick={() => void onCreate()} disabled={pending}>
              {pending ? "Creating..." : "Create election"}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Create election"
        description="Configure type, coverage and contests. Lifecycle validation runs on the backend when opening."
      />
      <div className="mx-auto max-w-3xl space-y-6">
        <section className="space-y-4 border border-line p-4">
          <Input
            label="Election name"
            value={name}
            error={errors.name}
            onChange={(event) => setName(event.target.value)}
          />
          <SelectField
            label="Election type"
            value={type}
            error={errors.type}
            allowEmpty
            emptyLabel="Select type"
            onChange={(event) => {
              const next = event.target.value;
              setType(isElectionType(next) ? next : "");
              if (isElectionType(next)) applyTypeDefaults(next);
            }}
            options={ELECTION_TYPES.map((item) => ({ value: item, label: item }))}
          />
          <Input
            label="Election date"
            type="date"
            value={date}
            error={errors.date}
            onChange={(event) => setDate(event.target.value)}
          />
          <TextareaField
            label="Description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </section>

        <section className="space-y-4 border border-line p-4">
          <SelectField
            label="Coverage level"
            value={coverageLevel}
            error={errors.coverage}
            onChange={(event) => {
              setCoverageLevel(event.target.value as CoverageLevel);
              setSelectedStateIds([]);
            }}
            options={[
              { value: "national", label: "National" },
              { value: "state", label: "State" },
            ]}
          />
          {coverageLevel === "state" ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-ink">States</legend>
              <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
                {geo.states.map((state) => {
                  const checked = selectedStateIds.includes(state.id);
                  return (
                    <label key={state.id} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-pine"
                        checked={checked}
                        onChange={() =>
                          setSelectedStateIds((current) =>
                            checked
                              ? current.filter((id) => id !== state.id)
                              : [...current, state.id],
                          )
                        }
                      />
                      {state.name}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ) : null}
        </section>

        <section className="space-y-4 border border-line p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Contests</h2>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setContestRows((current) => [...current, newContest()])}
            >
              Add contest
            </Button>
          </div>
          {errors.contests ? <p className="text-sm text-danger">{errors.contests}</p> : null}
          {contestRows.map((contest, index) => (
            <div key={contest.id} className="space-y-3 border border-line p-3">
              <Input
                label="Contest name"
                value={contest.name}
                error={errors[`contest-name-${index}`]}
                onChange={(event) =>
                  setContestRows((current) =>
                    current.map((row) =>
                      row.id === contest.id ? { ...row, name: event.target.value } : row,
                    ),
                  )
                }
              />
              <Input
                label="Position"
                value={contest.position}
                error={errors[`contest-position-${index}`]}
                onChange={(event) =>
                  setContestRows((current) =>
                    current.map((row) =>
                      row.id === contest.id ? { ...row, position: event.target.value } : row,
                    ),
                  )
                }
              />
              <Input
                label="Constituency / district label"
                value={contest.constituency}
                onChange={(event) =>
                  setContestRows((current) =>
                    current.map((row) =>
                      row.id === contest.id ? { ...row, constituency: event.target.value } : row,
                    ),
                  )
                }
              />
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold text-ink">Participating parties</legend>
                {errors[`contest-parties-${index}`] ? (
                  <p className="text-sm text-danger">{errors[`contest-parties-${index}`]}</p>
                ) : null}
                <div className="grid gap-2 sm:grid-cols-2">
                  {activeParties.map((party) => {
                    const checked = contest.partyIds.includes(party.id);
                    return (
                      <label
                        key={party.id}
                        className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="size-4 accent-pine"
                          checked={checked}
                          onChange={() =>
                            setContestRows((current) =>
                              current.map((row) =>
                                row.id === contest.id
                                  ? {
                                      ...row,
                                      partyIds: checked
                                        ? row.partyIds.filter((id) => id !== party.id)
                                        : [...row.partyIds, party.id],
                                    }
                                  : row,
                              ),
                            )
                          }
                        />
                        {party.acronym} — {party.name}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          ))}
        </section>

        <div className="flex gap-2">
          <Button type="button" onClick={goToReview}>
            Review
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.push("/dashboard/elections")}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
