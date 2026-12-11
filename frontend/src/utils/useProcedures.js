import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { getProcedures, getStoredUser } from '../services/api';
import {
  findProcedure, getPatientProcedureLabel, getProcedureLabel, getProcedurePrice,
} from '../config/procedureCodes';

/**
 * The clinic's procedure list (GET /api/procedures), loaded once and shared by every screen that
 * names or prices a procedure: treatment form, charting, invoices, patient record.
 *
 * - One request per signed-in user, refreshed in the background after CACHE_MS; a different user
 *   (login/logout) never sees the previous user's cache.
 * - `refreshProcedures()` re-reads it right away; the Procedures management screen calls it after
 *   every change so the other screens show the correction immediately.
 * - Includes inactive procedures, so old records still resolve; `offered` is the active subset.
 * - While the first load is in flight `labelFor` returns '…' (never a raw code); if the load
 *   fails it falls back to the code itself.
 * Patients do not use this (the server refuses them the list); the portal receives the names of
 * its own procedures with its treatments instead.
 */

const CACHE_MS = 5 * 60 * 1000;

const INITIAL = Object.freeze({ list: null, error: null });
let snapshot = INITIAL; // replaced (never mutated) so useSyncExternalStore sees changes
let loadedFor = null; // user id the snapshot belongs to
let loadedAt = 0;
let inFlight = null;
const listeners = new Set();

const publish = (next) => {
  snapshot = next;
  listeners.forEach((listener) => listener());
};

const currentUserKey = () => {
  const user = getStoredUser();
  return user?.id || user?.username || null;
};

const fetchProcedures = () => {
  const userKey = currentUserKey();
  const request = Promise.resolve()
    .then(() => getProcedures())
    .then((response) => {
      if (inFlight !== request || currentUserKey() !== userKey) return;
      loadedFor = userKey;
      loadedAt = Date.now();
      publish({ list: Array.isArray(response) ? response : [], error: null });
    })
    .catch((error) => {
      if (inFlight !== request) return;
      // Keep what we had (stale beats nothing); only a first load surfaces the error.
      publish(snapshot.list ? snapshot : { list: null, error: error?.message || 'error' });
    })
    .finally(() => {
      if (inFlight === request) inFlight = null;
    });
  inFlight = request;
  return request;
};

const ensureLoaded = () => {
  const userKey = currentUserKey();
  if (!userKey) return;
  if (loadedFor !== userKey && snapshot !== INITIAL) {
    loadedFor = null;
    snapshot = INITIAL;
  }
  if (inFlight) return;
  if (snapshot.list === null || Date.now() - loadedAt > CACHE_MS) fetchProcedures();
};

/** Re-reads the list now (call after creating, editing, deactivating or reordering). */
export const refreshProcedures = () => fetchProcedures();

/** For tests. */
export const resetProceduresCache = () => {
  snapshot = INITIAL;
  loadedFor = null;
  loadedAt = 0;
  inFlight = null;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
// Another user's cache is never shown (a stable INITIAL stands in until their own load finishes).
const getSnapshot = () => (snapshot.list && loadedFor !== currentUserKey() ? INITIAL : snapshot);

/**
 * @returns {{
 *   procedures: Array,        every procedure, inactive included, in the clinic's order
 *   offered: Array,           active procedures only: what a new treatment may use
 *   loading: boolean,         true until the first load finishes or fails
 *   error: string|null,
 *   reload: () => Promise,
 *   find: (code) => object|undefined,
 *   labelFor: (code) => string,         clinical name in the UI language
 *   patientLabelFor: (code) => string,  plain-language name in the UI language
 *   priceFor: (code) => number
 * }}
 */
const useProcedures = () => {
  const { i18n } = useTranslation();
  const { list, error } = useSyncExternalStore(subscribe, getSnapshot, () => INITIAL);

  useEffect(() => {
    ensureLoaded();
  }, [list]);

  const loading = list === null && !error;
  const procedures = useMemo(() => list || [], [list]);
  const offered = useMemo(() => procedures.filter((procedure) => procedure.active !== false), [procedures]);
  const language = i18n.language;

  const find = useCallback((code) => findProcedure(procedures, code), [procedures]);
  const labelFor = useCallback((code) => (
    loading ? '…' : getProcedureLabel(procedures, code, language)
  ), [loading, procedures, language]);
  const patientLabelFor = useCallback((code) => (
    loading ? '…' : getPatientProcedureLabel(procedures, code, language)
  ), [loading, procedures, language]);
  const priceFor = useCallback((code) => getProcedurePrice(procedures, code), [procedures]);

  return {
    procedures, offered, loading, error, reload: refreshProcedures, find, labelFor, patientLabelFor, priceFor,
  };
};

export default useProcedures;
