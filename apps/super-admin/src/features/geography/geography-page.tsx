"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FilterBar } from "@/components/ui/filter-bar";
import { Input } from "@/components/ui/input";
import { InlineLoading, PageLoading } from "@/components/ui/loading";
import { SearchInput } from "@/components/ui/search-input";
import { SelectField } from "@/components/ui/select-field";
import { regions } from "@/data/geography";
import { adminApi, adminErrorMessage } from "@/lib/admin-api";
import { downloadBackendFile } from "@/lib/download-backend-file";

type GeoItem = { id: string; name: string; code?: string; stateId?: string; lgaId?: string; wardId?: string };

type Trail =
  | { level: "country" }
  | { level: "state"; state: GeoItem }
  | { level: "lga"; state: GeoItem; lga: GeoItem }
  | { level: "ward"; state: GeoItem; lga: GeoItem; ward: GeoItem }
  | { level: "pu"; state: GeoItem; lga: GeoItem; ward: GeoItem; unit: GeoItem };

export function GeographyPage() {
  const [trail, setTrail] = useState<Trail>({ level: "country" });
  const [items, setItems] = useState<GeoItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createCode, setCreateCode] = useState("");
  const [createRegionId, setCreateRegionId] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (trail.level === "country") {
        const data = await adminApi<{ items: GeoItem[] }>("geography/states");
        setItems(data.items);
      } else if (trail.level === "state") {
        const data = await adminApi<{ items: GeoItem[] }>(
          `geography/lgas?stateId=${encodeURIComponent(trail.state.id)}`,
        );
        setItems(data.items);
      } else if (trail.level === "lga") {
        const data = await adminApi<{ items: GeoItem[] }>(
          `geography/wards?lgaId=${encodeURIComponent(trail.lga.id)}`,
        );
        setItems(data.items);
      } else if (trail.level === "ward") {
        const data = await adminApi<{ items: GeoItem[] }>(
          `geography/polling-units?wardId=${encodeURIComponent(trail.ward.id)}`,
        );
        setItems(data.items);
      } else {
        setItems([]);
      }
    } catch (err) {
      setError(adminErrorMessage(err));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [trail]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setCreateName("");
    setCreateCode("");
    setCreateRegionId("");
    setCreateError(null);
    setCreateSuccess(null);
  }, [trail]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(needle) ||
        (item.code?.toLowerCase().includes(needle) ?? false),
    );
  }, [items, query]);

  const breadcrumbs = useMemo(() => {
    const crumbs: Array<{ label: string; onClick?: () => void }> = [
      { label: "Nigeria", onClick: () => setTrail({ level: "country" }) },
    ];
    if (trail.level !== "country") {
      crumbs.push({
        label: trail.state.name,
        onClick: () => setTrail({ level: "state", state: trail.state }),
      });
    }
    if (trail.level === "lga" || trail.level === "ward" || trail.level === "pu") {
      crumbs.push({
        label: trail.lga.name,
        onClick: () => setTrail({ level: "lga", state: trail.state, lga: trail.lga }),
      });
    }
    if (trail.level === "ward" || trail.level === "pu") {
      crumbs.push({
        label: trail.ward.name,
        onClick: () =>
          setTrail({ level: "ward", state: trail.state, lga: trail.lga, ward: trail.ward }),
      });
    }
    if (trail.level === "pu") crumbs.push({ label: trail.unit.name });
    return crumbs;
  }, [trail]);

  const exportQuery = useMemo(() => {
    if (trail.level === "country") return "geography/export?format=csv&level=states";
    if (trail.level === "state") {
      return `geography/export?format=csv&level=lgas&parentId=${encodeURIComponent(trail.state.id)}`;
    }
    if (trail.level === "lga") {
      return `geography/export?format=csv&level=wards&parentId=${encodeURIComponent(trail.lga.id)}`;
    }
    if (trail.level === "ward") {
      return `geography/export?format=csv&level=polling-units&parentId=${encodeURIComponent(trail.ward.id)}`;
    }
    return null;
  }, [trail]);

  async function onExportCsv() {
    if (!exportQuery || exporting) return;
    setExporting(true);
    setError(null);
    try {
      await downloadBackendFile(exportQuery);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  }

  async function onCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (trail.level === "pu" || creating) return;
    setCreateError(null);
    setCreateSuccess(null);
    const name = createName.trim();
    const code = createCode.trim();
    if (!name || !code) {
      setCreateError("Name and code are required.");
      return;
    }
    if (trail.level === "country" && !createRegionId) {
      setCreateError("Select a region for the new state.");
      return;
    }
    setCreating(true);
    try {
      if (trail.level === "country") {
        await adminApi("geography/states", {
          method: "POST",
          body: JSON.stringify({ name, code, regionId: createRegionId }),
        });
      } else if (trail.level === "state") {
        await adminApi("geography/lgas", {
          method: "POST",
          body: JSON.stringify({ name, code, stateId: trail.state.id }),
        });
      } else if (trail.level === "lga") {
        await adminApi("geography/wards", {
          method: "POST",
          body: JSON.stringify({ name, code, lgaId: trail.lga.id }),
        });
      } else if (trail.level === "ward") {
        await adminApi("geography/polling-units", {
          method: "POST",
          body: JSON.stringify({ name, code, wardId: trail.ward.id }),
        });
      }
      setCreateSuccess("Record created.");
      setCreateName("");
      setCreateCode("");
      setCreateRegionId("");
      void load();
    } catch (err) {
      setCreateError(adminErrorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  const createLabel =
    trail.level === "country"
      ? "state"
      : trail.level === "state"
        ? "LGA"
        : trail.level === "lga"
          ? "ward"
          : trail.level === "ward"
            ? "polling unit"
            : null;

  return (
    <div>
      <PageHeader
        title="Geography"
        description="Browse and maintain the geography hierarchy. Export the current list or add records at the level you are viewing."
        actions={
          exportQuery ? (
            <Button type="button" variant="secondary" disabled={exporting} onClick={() => void onExportCsv()}>
              {exporting ? <InlineLoading label="Exporting..." /> : "Export CSV"}
            </Button>
          ) : null
        }
      />

      <nav className="mb-4 flex flex-wrap items-center gap-2 text-sm" aria-label="Geography breadcrumb">
        {breadcrumbs.map((crumb, index) => (
          <span key={`${crumb.label}-${index}`} className="flex items-center gap-2">
            {index > 0 ? <span className="text-muted">/</span> : null}
            {crumb.onClick ? (
              <button type="button" className="font-semibold text-pine hover:underline" onClick={crumb.onClick}>
                {crumb.label}
              </button>
            ) : (
              <span className="font-semibold text-ink">{crumb.label}</span>
            )}
          </span>
        ))}
      </nav>

      {trail.level !== "pu" ? (
        <FilterBar>
          <SearchInput
            label="Search"
            value={query}
            onChange={setQuery}
            placeholder="Search by name or code"
          />
        </FilterBar>
      ) : null}

      {createLabel ? (
        <form
          className="mb-5 max-w-xl space-y-3 border border-line bg-pine-soft/30 p-4"
          onSubmit={onCreate}
          noValidate
        >
          <p className="text-sm font-semibold text-ink">Add {createLabel}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Name"
              value={createName}
              onChange={(event) => setCreateName(event.target.value)}
              disabled={creating}
              required
            />
            <Input
              label="Code"
              value={createCode}
              onChange={(event) => setCreateCode(event.target.value)}
              disabled={creating}
              required
            />
          </div>
          {trail.level === "country" ? (
            <SelectField
              label="Region"
              value={createRegionId}
              allowEmpty
              emptyLabel="Select region"
              onChange={(event) => setCreateRegionId(event.target.value)}
              options={regions.map((region) => ({ value: region.id, label: region.name }))}
            />
          ) : null}
          {createError ? (
            <p className="text-sm text-danger" role="alert">
              {createError}
            </p>
          ) : null}
          {createSuccess ? (
            <p className="text-sm text-pine" role="status">
              {createSuccess}
            </p>
          ) : null}
          <Button type="submit" disabled={creating}>
            {creating ? <InlineLoading label="Saving..." /> : `Create ${createLabel}`}
          </Button>
        </form>
      ) : null}

      {loading ? <PageLoading label="Loading geography..." /> : null}
      {!loading && error ? (
        <ErrorState title="Unable to load geography" message={error} onRetry={() => void load()} />
      ) : null}

      {!loading && !error && trail.level === "pu" ? (
        <div className="max-w-xl border border-line p-4">
          <dl className="grid gap-3 text-sm">
            <div>
              <dt className="text-muted">Name</dt>
              <dd className="font-semibold text-ink">{trail.unit.name}</dd>
            </div>
            <div>
              <dt className="text-muted">Code</dt>
              <dd>{trail.unit.code ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted">Stable ID</dt>
              <dd className="font-mono text-xs">{trail.unit.id}</dd>
            </div>
          </dl>
        </div>
      ) : null}

      {!loading && !error && trail.level !== "pu" && filtered.length === 0 ? (
        <EmptyState title="No records" message="No geography records match the current view." />
      ) : null}

      {!loading && !error && trail.level !== "pu" && filtered.length > 0 ? (
        <DataTable
          rows={filtered}
          onRowClick={(row) => {
            if (trail.level === "country") setTrail({ level: "state", state: row });
            else if (trail.level === "state")
              setTrail({ level: "lga", state: trail.state, lga: row });
            else if (trail.level === "lga")
              setTrail({ level: "ward", state: trail.state, lga: trail.lga, ward: row });
            else if (trail.level === "ward")
              setTrail({
                level: "pu",
                state: trail.state,
                lga: trail.lga,
                ward: trail.ward,
                unit: row,
              });
          }}
          columns={[
            { key: "name", header: "Name", render: (row) => row.name },
            { key: "code", header: "Code", render: (row) => row.code ?? "—" },
            {
              key: "id",
              header: "ID",
              render: (row) => <span className="font-mono text-xs">{row.id}</span>,
            },
          ]}
        />
      ) : null}
    </div>
  );
}
