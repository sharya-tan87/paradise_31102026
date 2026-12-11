import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { getClinicSettings, getStoredUser } from '../services/api';
import { DEFAULT_TOOTH_NUMBERING, normalizeSystem, toDisplayTooth } from './toothNumbering';

/**
 * The clinic's settings (GET /api/settings), loaded once and shared by every screen, the patient
 * portal included. Same caching rules as useProcedures:
 *
 * - one request per signed-in user, refreshed in the background after CACHE_MS; a different user
 *   (login/logout) never sees the previous user's cache;
 * - `refreshClinicSettings()` re-reads right away; `setClinicSettings(settings)` publishes what a
 *   save returned, so the screen that changed a setting shows it at once.
 *
 * If the settings cannot be loaded the defaults apply (tooth numbering: Universal, which is what
 * the database holds). That is safe because every tooth number on screen names its system.
 */

const CACHE_MS = 5 * 60 * 1000;
export const DEFAULT_CLINIC_SETTINGS = Object.freeze({ toothNumbering: DEFAULT_TOOTH_NUMBERING });

const INITIAL = Object.freeze({ settings: null, error: null });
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
  try {
    const user = getStoredUser();
    return user?.id || user?.username || null;
  } catch {
    return null;
  }
};

const fetchSettings = () => {
  const userKey = currentUserKey();
  const request = Promise.resolve()
    .then(() => getClinicSettings())
    .then((response) => {
      if (inFlight !== request || currentUserKey() !== userKey) return;
      loadedFor = userKey;
      loadedAt = Date.now();
      publish({ settings: response && typeof response === 'object' ? response : {}, error: null });
    })
    .catch((error) => {
      if (inFlight !== request) return;
      // Keep what we had (stale beats nothing); only a first load surfaces the error.
      publish(snapshot.settings ? snapshot : { settings: null, error: error?.message || 'error' });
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
  if (snapshot.settings === null || Date.now() - loadedAt > CACHE_MS) fetchSettings();
};

/** Re-reads the settings now. */
export const refreshClinicSettings = () => fetchSettings();

/** Publishes settings the server just returned (after a save), without another request. */
export const setClinicSettings = (settings) => {
  inFlight = null; // an older read still in flight must not overwrite the newer answer
  loadedFor = currentUserKey();
  loadedAt = Date.now();
  publish({ settings: { ...settings }, error: null });
};

/** For tests. */
export const resetClinicSettingsCache = () => {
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
const getSnapshot = () => (snapshot.settings && loadedFor !== currentUserKey() ? INITIAL : snapshot);

/**
 * @returns {{
 *   settings: { toothNumbering: 'universal' | 'fdi' },  defaults until loaded
 *   loading: boolean,     true until the first load finishes or fails
 *   error: string|null,   set when the first load failed (defaults are then in use)
 *   reload: () => Promise
 * }}
 */
const useClinicSettings = () => {
  const { settings: loaded, error } = useSyncExternalStore(subscribe, getSnapshot, () => INITIAL);

  useEffect(() => {
    ensureLoaded();
  }, [loaded]);

  const loading = loaded === null && !error && currentUserKey() !== null;
  const settings = useMemo(() => ({
    ...DEFAULT_CLINIC_SETTINGS,
    ...loaded,
    toothNumbering: normalizeSystem(loaded?.toothNumbering),
  }), [loaded]);

  return { settings, loading, error, reload: refreshClinicSettings };
};

/**
 * How to show tooth numbers in the clinic's system. Stored numbers are always Universal; every
 * screen that shows one goes through here, and every string it returns names the system, so a
 * number on screen or on paper cannot be read in the wrong one.
 *
 * @returns {{
 *   system: 'universal' | 'fdi',
 *   loading: boolean,
 *   systemLabel: string,                    'Universal' | 'FDI'
 *   toothNumber: (stored) => number|null,   the number to show, e.g. 19 -> 36 in FDI
 *   toothName: (stored) => string,          'Tooth 36 (FDI)', for aria-labels and titles
 *   formatTeeth: (storedList) => string     '36, 37 (FDI)'; '' for none; '…' while loading
 * }}
 */
export const useToothNumbering = () => {
  const { t } = useTranslation();
  const { settings, loading } = useClinicSettings();
  const system = settings.toothNumbering;
  const systemLabel = t(`toothNumbering.short.${system}`);

  const toothNumber = useCallback((stored) => toDisplayTooth(stored, system), [system]);

  const toothName = useCallback((stored) => {
    const number = toDisplayTooth(stored, system);
    return number === null
      ? t('toothNumbering.unrecognised', { value: String(stored) })
      : t('toothNumbering.tooth', { number, system: systemLabel });
  }, [system, systemLabel, t]);

  const formatTeeth = useCallback((storedList) => {
    const list = Array.isArray(storedList) ? storedList : [];
    if (list.length === 0) return '';
    if (loading) return '…';
    const known = list.map((stored) => toDisplayTooth(stored, system)).filter((number) => number !== null).sort((a, b) => a - b);
    // A stored value that is not a Universal tooth is shown as it is and flagged, never converted.
    const unknown = list.filter((stored) => toDisplayTooth(stored, system) === null)
      .map((stored) => t('toothNumbering.unrecognised', { value: String(stored) }));
    const parts = [];
    if (known.length > 0) parts.push(t('toothNumbering.list', { teeth: known.join(', '), system: systemLabel }));
    return [...parts, ...unknown].join(', ');
  }, [loading, system, systemLabel, t]);

  return { system, loading, systemLabel, toothNumber, toothName, formatTeeth };
};

export default useClinicSettings;
