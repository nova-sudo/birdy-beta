"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchIntake, patchIntake } from "@/lib/intake";

const DELAY_MS = 600;
const RETRIES = 2;

/** Merge a saved patch into the local copy the same way the server does: dict parts one level deep. */
function merge(intake, patch) {
  const next = { ...intake };
  for (const [key, value] of Object.entries(patch)) {
    next[key] = value && typeof value === "object" && !Array.isArray(value) ? { ...(intake[key] || {}), ...value } : value;
  }
  return next;
}

function mergePatches(a, b) {
  return merge(a, b);
}

/**
 * The caller's intake with autosave. `update(patch)` changes the local copy at once and saves
 * after a short pause, folding quick edits into one request; `flush()` saves now (call it before
 * moving to the next step). A save that fails is retried quietly; after that `error` is set and
 * stays until a save goes through.
 */
export function useIntake() {
  const [intake, setIntake] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef(null);
  const timer = useRef(null);
  const inFlight = useRef(Promise.resolve());

  const reload = useCallback(async () => {
    try {
      setLoadError(null);
      setIntake(await fetchIntake());
    } catch (e) {
      setLoadError(e);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const send = useCallback(async () => {
    const patch = pending.current;
    pending.current = null;
    if (!patch) return;
    setSaving(true);
    let last;
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
      try {
        const saved = await patchIntake(patch);
        // Keep anything typed while this save was out.
        setIntake(pending.current ? merge(saved, pending.current) : saved);
        setError(null);
        setSaving(false);
        return saved;
      } catch (e) {
        last = e;
        if (e.status && e.status < 500) break;
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
    // Put the patch back so the next save carries it.
    pending.current = pending.current ? mergePatches(patch, pending.current) : patch;
    setError(last);
    setSaving(false);
    throw last;
  }, []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    inFlight.current = inFlight.current.catch(() => {}).then(send);
    return inFlight.current;
  }, [send]);

  const update = useCallback((patch) => {
    setIntake((cur) => (cur ? merge(cur, patch) : cur));
    pending.current = pending.current ? mergePatches(pending.current, patch) : patch;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { flush().catch(() => {}); }, DELAY_MS);
  }, [flush]);

  // Take an intake another call returned (a file added, a step finished) without losing unsaved typing.
  const adopt = useCallback((saved) => {
    setIntake(pending.current ? merge(saved, pending.current) : saved);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { intake, setIntake, adopt, loadError, reload, update, flush, saving, error };
}
