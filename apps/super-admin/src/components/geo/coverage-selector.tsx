"use client";

import { useState } from "react";
import { SelectField } from "@/components/ui/select-field";
import {
  expectedPollingUnits,
  lgasForState,
  regions,
  states,
  statesForRegion,
  summarizeCoverage,
  unitsForWard,
  wardsForLga,
  type CoverageLevel,
  type ElectionCoverage,
  type RegionId,
} from "@/data/geography";

const levels: Array<{ value: CoverageLevel; label: string }> = [
  { value: "national", label: "National" },
  { value: "regional", label: "Regional" },
  { value: "state", label: "State" },
  { value: "lga", label: "LGA" },
  { value: "ward", label: "Ward" },
  { value: "polling_unit", label: "Polling Unit" },
];

function toggleValue(list: string[], id: string) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

function MultiCheck({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: Array<{ id: string; label: string; hint?: string }>;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = options.filter((option) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return (
      option.label.toLowerCase().includes(needle) ||
      (option.hint?.toLowerCase().includes(needle) ?? false)
    );
  });

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-ink">{label}</legend>
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={`Search ${label.toLowerCase()}`}
        className="min-h-11 w-full rounded border border-line bg-white px-3 text-[15px] outline-none placeholder:text-muted focus:border-pine"
      />
      <div className="max-h-48 space-y-2 overflow-y-auto border border-line p-3">
        {options.length === 0 ? (
          <p className="text-sm text-muted">No options available for the current selection.</p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-muted">No matches for “{query}”.</p>
        ) : (
          filtered.map((option) => (
            <label key={option.id} className="flex min-h-10 cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1 size-4 accent-pine"
                checked={selected.includes(option.id)}
                onChange={() => onChange(toggleValue(selected, option.id))}
              />
              <span>
                <span className="font-medium text-ink">{option.label}</span>
                {option.hint ? <span className="block text-muted">{option.hint}</span> : null}
              </span>
            </label>
          ))
        )}
      </div>
    </fieldset>
  );
}

export function CoverageSelector({
  value,
  onChange,
}: {
  value: ElectionCoverage;
  onChange: (next: ElectionCoverage) => void;
}) {
  const singleStateId = value.stateIds[0] ?? "";
  const singleLgaId = value.lgaIds[0] ?? "";
  const singleWardId = value.wardIds[0] ?? "";

  return (
    <div className="space-y-4">
      <SelectField
        label="Coverage Level"
        value={value.level}
        onChange={(event) => {
          const level = event.target.value as CoverageLevel;
          onChange({
            level,
            regionIds: [],
            stateIds: [],
            lgaIds: [],
            wardIds: [],
            pollingUnitIds: [],
          });
        }}
        options={levels}
      />

      {value.level === "national" ? (
        <div className="border border-line bg-[#fafafa] p-3 text-sm text-ink">
          National coverage includes all states and FCT ({states.length} jurisdictions in this demonstration dataset).
        </div>
      ) : null}

      {value.level === "regional" ? (
        <MultiCheck
          label="Geopolitical zones"
          selected={value.regionIds}
          onChange={(regionIds) => onChange({ ...value, regionIds: regionIds as RegionId[] })}
          options={regions.map((region) => ({
            id: region.id,
            label: region.name,
            hint: statesForRegion(region.id)
              .map((state) => state.name)
              .join(", "),
          }))}
        />
      ) : null}

      {value.level === "state" ? (
        <MultiCheck
          label="States"
          selected={value.stateIds}
          onChange={(stateIds) => onChange({ ...value, stateIds })}
          options={states.map((state) => ({
            id: state.id,
            label: state.name,
            hint: regions.find((region) => region.id === state.regionId)?.name,
          }))}
        />
      ) : null}

      {value.level === "lga" ? (
        <>
          <SelectField
            label="State"
            value={singleStateId}
            allowEmpty
            emptyLabel="Select state"
            onChange={(event) =>
              onChange({
                ...value,
                stateIds: event.target.value ? [event.target.value] : [],
                lgaIds: [],
              })
            }
            options={states.map((state) => ({ value: state.id, label: state.name }))}
          />
          <MultiCheck
            label="LGAs"
            selected={value.lgaIds}
            onChange={(lgaIds) => onChange({ ...value, lgaIds })}
            options={lgasForState(singleStateId).map((lga) => ({ id: lga.id, label: lga.name }))}
          />
        </>
      ) : null}

      {value.level === "ward" ? (
        <>
          <SelectField
            label="State"
            value={singleStateId}
            allowEmpty
            emptyLabel="Select state"
            onChange={(event) =>
              onChange({
                ...value,
                stateIds: event.target.value ? [event.target.value] : [],
                lgaIds: [],
                wardIds: [],
              })
            }
            options={states.map((state) => ({ value: state.id, label: state.name }))}
          />
          <SelectField
            label="LGA"
            value={singleLgaId}
            allowEmpty
            emptyLabel="Select LGA"
            onChange={(event) =>
              onChange({
                ...value,
                lgaIds: event.target.value ? [event.target.value] : [],
                wardIds: [],
              })
            }
            options={lgasForState(singleStateId).map((lga) => ({ value: lga.id, label: lga.name }))}
          />
          <MultiCheck
            label="Wards"
            selected={value.wardIds}
            onChange={(wardIds) => onChange({ ...value, wardIds })}
            options={wardsForLga(singleLgaId).map((ward) => ({ id: ward.id, label: ward.name }))}
          />
        </>
      ) : null}

      {value.level === "polling_unit" ? (
        <>
          <SelectField
            label="State"
            value={singleStateId}
            allowEmpty
            emptyLabel="Select state"
            onChange={(event) =>
              onChange({
                ...value,
                stateIds: event.target.value ? [event.target.value] : [],
                lgaIds: [],
                wardIds: [],
                pollingUnitIds: [],
              })
            }
            options={states.map((state) => ({ value: state.id, label: state.name }))}
          />
          <SelectField
            label="LGA"
            value={singleLgaId}
            allowEmpty
            emptyLabel="Select LGA"
            onChange={(event) =>
              onChange({
                ...value,
                lgaIds: event.target.value ? [event.target.value] : [],
                wardIds: [],
                pollingUnitIds: [],
              })
            }
            options={lgasForState(singleStateId).map((lga) => ({ value: lga.id, label: lga.name }))}
          />
          <SelectField
            label="Ward"
            value={singleWardId}
            allowEmpty
            emptyLabel="Select ward"
            onChange={(event) =>
              onChange({
                ...value,
                wardIds: event.target.value ? [event.target.value] : [],
                pollingUnitIds: [],
              })
            }
            options={wardsForLga(singleLgaId).map((ward) => ({ value: ward.id, label: ward.name }))}
          />
          <MultiCheck
            label="Polling units"
            selected={value.pollingUnitIds}
            onChange={(pollingUnitIds) => onChange({ ...value, pollingUnitIds })}
            options={unitsForWard(singleWardId).map((unit) => ({ id: unit.id, label: unit.name }))}
          />
        </>
      ) : null}

      <div className="border border-line bg-pine-soft/40 p-3 text-sm text-ink">
        <p className="font-semibold">Coverage preview</p>
        <p className="mt-1">{summarizeCoverage(value)}</p>
        <p className="mt-2 text-muted">
          Expected polling units in this coverage: {expectedPollingUnits(value)}
        </p>
      </div>
    </div>
  );
}

export function CoverageSummary({ coverage }: { coverage: ElectionCoverage }) {
  return (
    <div className="space-y-2 text-sm text-ink">
      <p>
        <span className="font-semibold">Level:</span> {coverage.level.replace("_", " ")}
      </p>
      <p>{summarizeCoverage(coverage)}</p>
      <p className="text-muted">Expected polling units: {expectedPollingUnits(coverage)}</p>
    </div>
  );
}
