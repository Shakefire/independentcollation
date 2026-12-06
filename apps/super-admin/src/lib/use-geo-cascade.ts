"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApi, adminErrorMessage } from "./admin-api";

export type GeoOption = { id: string; name: string; code?: string };

type ListResponse = { items: GeoOption[] };

export function useGeoCascade(selection: {
  stateId: string;
  lgaId: string;
  wardId: string;
}) {
  const [states, setStates] = useState<GeoOption[]>([]);
  const [lgas, setLgas] = useState<GeoOption[]>([]);
  const [wards, setWards] = useState<GeoOption[]>([]);
  const [pollingUnits, setPollingUnits] = useState<GeoOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadingStates, setLoadingStates] = useState(true);

  const loadStates = useCallback(async () => {
    setLoadingStates(true);
    setError(null);
    try {
      const data = await adminApi<ListResponse>("geography/states");
      setStates(data.items);
    } catch (err) {
      setError(adminErrorMessage(err));
      setStates([]);
    } finally {
      setLoadingStates(false);
    }
  }, []);

  useEffect(() => {
    void loadStates();
  }, [loadStates]);

  useEffect(() => {
    if (!selection.stateId) {
      setLgas([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const data = await adminApi<ListResponse>(
          `geography/lgas?stateId=${encodeURIComponent(selection.stateId)}`,
        );
        if (!cancelled) setLgas(data.items);
      } catch (err) {
        if (!cancelled) {
          setError(adminErrorMessage(err));
          setLgas([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selection.stateId]);

  useEffect(() => {
    if (!selection.lgaId) {
      setWards([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const data = await adminApi<ListResponse>(
          `geography/wards?lgaId=${encodeURIComponent(selection.lgaId)}`,
        );
        if (!cancelled) setWards(data.items);
      } catch (err) {
        if (!cancelled) {
          setError(adminErrorMessage(err));
          setWards([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selection.lgaId]);

  useEffect(() => {
    if (!selection.wardId) {
      setPollingUnits([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const data = await adminApi<ListResponse>(
          `geography/polling-units?wardId=${encodeURIComponent(selection.wardId)}`,
        );
        if (!cancelled) setPollingUnits(data.items);
      } catch (err) {
        if (!cancelled) {
          setError(adminErrorMessage(err));
          setPollingUnits([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selection.wardId]);

  return {
    states,
    lgas,
    wards,
    pollingUnits,
    error,
    loadingStates,
    reloadStates: loadStates,
  };
}
