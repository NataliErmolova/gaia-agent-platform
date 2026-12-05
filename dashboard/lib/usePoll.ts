"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Calls `load` now and every `ms` milliseconds while the tab is visible. */
export function usePoll<T>(load: () => Promise<T>, ms = 4000, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  const reload = useCallback(async () => {
    try {
      const d = await loadRef.current();
      setData(d);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const tick = () => {
      if (alive && document.visibilityState === "visible") void reload();
    };
    tick();
    const t = setInterval(tick, ms);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload, ms, ...deps]);

  return { data, error, loading, reload };
}

/** The operator's name, remembered in this browser. Every human action is recorded under it. */
export function useOperator(): [string, (v: string) => void] {
  const [name, setName] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(localStorage.getItem("ct-operator") ?? "");
  }, []);
  const save = useCallback((v: string) => {
    setName(v);
    localStorage.setItem("ct-operator", v);
  }, []);
  return [name, save];
}
