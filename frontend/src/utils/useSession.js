import { useMemo, useSyncExternalStore } from 'react';
import { getSessionSnapshot, parseStoredUser, subscribeSession } from '../services/api';

/** Current logged-in user (including tokens) or null; re-renders on login, logout and profile updates. */
const useSession = () => {
    const raw = useSyncExternalStore(subscribeSession, getSessionSnapshot);
    return useMemo(() => parseStoredUser(raw), [raw]);
};

export default useSession;
