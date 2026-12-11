import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Notice state for components/LiveNotice. `show(notice, ms)` hides the notice after `ms`
 * (default 6s); pass `ms = null` to keep it until replaced or cleared (e.g. when it offers actions).
 */
const useNotice = () => {
    const [notice, setNotice] = useState(null);
    const timer = useRef(null);

    const clear = useCallback(() => {
        clearTimeout(timer.current);
        setNotice(null);
    }, []);

    const show = useCallback((next, ms = 6000) => {
        clearTimeout(timer.current);
        setNotice(next);
        if (ms) timer.current = setTimeout(() => setNotice(null), ms);
    }, []);

    useEffect(() => () => clearTimeout(timer.current), []);

    return { notice, show, clear };
};

export default useNotice;
