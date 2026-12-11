import { useMemo, useSyncExternalStore } from 'react';
import { getSessionSnapshot, parseStoredUser, subscribeSession } from '../services/api';

const getServerSnapshot = () => null;

/** Current logged-in user (including tokens) or null; re-renders on login, logout and profile updates. */
const useSession = () => {
    // Nobody is signed in on the server (prerender); the first client render of prerendered HTML agrees, then the real session shows
    const raw = useSyncExternalStore(subscribeSession, getSessionSnapshot, getServerSnapshot);
    return useMemo(() => parseStoredUser(raw), [raw]);
};

export default useSession;
