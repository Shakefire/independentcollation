"use client";

import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import {
  emptyGeoFilter,
  lgasForState,
  regions,
  statesForRegion,
  summarizeGeoFilter,
  unitsForWard,
  wardsForLga,
  type GeoFilterValue,
} from "@/data/geography";

export function GeoFilterFields({
  value,
  onChange,
  showClear = false,
}: {
  value: GeoFilterValue;
  onChange: (next: GeoFilterValue) => void;
  showClear?: boolean;
}) {
  const stateOptions = statesForRegion(value.regionId);
  const lgaOptions = lgasForState(value.stateId);
  const wardOptions = wardsForLga(value.lgaId);
  const unitOptions = unitsForWard(value.wardId);

  return (
    <>
      <SelectField
        label="Region"
        value={value.regionId}
        allowEmpty
        emptyLabel="All regions"
        onChange={(event) =>
          onChange({
            regionId: event.target.value,
            stateId: "",
            lgaId: "",
            wardId: "",
            pollingUnitId: "",
          })
        }
        options={regions.map((region) => ({ value: region.id, label: region.name }))}
      />
      <SelectField
        label="State"
        value={value.stateId}
        allowEmpty
        emptyLabel="All states"
        onChange={(event) =>
          onChange({
            ...value,
            stateId: event.target.value,
            lgaId: "",
            wardId: "",
            pollingUnitId: "",
          })
        }
        options={stateOptions.map((state) => ({ value: state.id, label: state.name }))}
      />
      <SelectField
        label="LGA"
        value={value.lgaId}
        allowEmpty
        emptyLabel="All LGAs"
        onChange={(event) =>
          onChange({
            ...value,
            lgaId: event.target.value,
            wardId: "",
            pollingUnitId: "",
          })
        }
        options={lgaOptions.map((lga) => ({ value: lga.id, label: lga.name }))}
      />
      <SelectField
        label="Ward"
        value={value.wardId}
        allowEmpty
        emptyLabel="All wards"
        onChange={(event) =>
          onChange({
            ...value,
            wardId: event.target.value,
            pollingUnitId: "",
          })
        }
        options={wardOptions.map((ward) => ({ value: ward.id, label: ward.name }))}
      />
      <SelectField
        label="Polling Unit"
        value={value.pollingUnitId}
        allowEmpty
        emptyLabel="All polling units"
        onChange={(event) => onChange({ ...value, pollingUnitId: event.target.value })}
        options={unitOptions.map((unit) => ({ value: unit.id, label: unit.name }))}
      />
      {showClear ? (
        <div className="flex flex-col justify-end">
          <Button type="button" variant="secondary" onClick={() => onChange(emptyGeoFilter)}>
            Clear geography
          </Button>
        </div>
      ) : null}
      <p className="sm:col-span-2 lg:col-span-4 text-sm text-muted">
        Scope: {summarizeGeoFilter(value)}
      </p>
    </>
  );
}
