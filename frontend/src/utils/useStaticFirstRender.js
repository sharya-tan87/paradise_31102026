import { useState, useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * True while the page is being produced for the prerendered HTML (server render) and during the first
 * client render that hydrates it; false from the next render on, and always false when the page is
 * rendered by the browser from scratch. Lets a component render its static, request-free form first
 * (fallback list, no loading state) so hydration matches the HTML, then switch to live data.
 */
export const useIsStaticSnapshot = () => useSyncExternalStore(subscribe, () => false, () => true);

/**
 * Like useIsStaticSnapshot but frozen at the first render: "did this component start from prerendered
 * markup?". Use it to choose initial state; it never flips back.
 */
const useStartedStatic = () => {
    const isStatic = useIsStaticSnapshot();
    const [startedStatic] = useState(isStatic);
    return startedStatic;
};

export default useStartedStatic;
