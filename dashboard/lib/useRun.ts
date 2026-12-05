"use client";

import { useEffect, useState } from "react";
import { api, runner, type RunFull, type RunnerRun } from "./api";

/** Follows one run: the Control Tower's record and the runner's state, every 0.9s while it runs. */
export function useRun(runId: string | null) {
  const [data, setData] = useState<RunFull | null>(null);
  const [state, setState] = useState<RunnerRun | null>(null);
  const done = state?.state === "done" || state?.state === "error";
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setData(null);
    setState(null);
  }, [runId]);
  useEffect(() => {
    if (!runId) return;
    let alive = true;
    const tick = async () => {
      const [d, s] = await Promise.allSettled([api.run(runId), runner.run(runId)]);
      if (!alive) return;
      if (d.status === "fulfilled" && d.value?.run?.id === runId) setData(d.value);
      if (s.status === "fulfilled") setState(s.value);
    };
    void tick();
    const t = setInterval(tick, done ? 5000 : 900);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [runId, done]);
  return { data, state };
}
