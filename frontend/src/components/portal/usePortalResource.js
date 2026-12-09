import { useCallback, useEffect, useState } from 'react';

/**
 * Loads one portal endpoint. `load` must be a stable function (e.g. an api.js export)
 * resolving to the `{ success, data }` envelope.
 * @returns {{ data: any, loading: boolean, error: object|null, reload: () => void }}
 */
const usePortalResource = (load) => {
    const [state, setState] = useState({ data: null, loading: true, error: null });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        load()
            .then((response) => {
                if (!cancelled) setState({ data: response?.data ?? null, loading: false, error: null });
            })
            .catch((error) => {
                if (!cancelled) setState({ data: null, loading: false, error });
            });
        return () => {
            cancelled = true;
        };
    }, [load, attempt]);

    const reload = useCallback(() => {
        setState((current) => ({ ...current, loading: true, error: null }));
        setAttempt((count) => count + 1);
    }, []);

    return { ...state, reload };
};

export default usePortalResource;
