import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getPublicServices } from '../services/api';
import businessConfig from '../config/business';
import useStartedStatic from './useStaticFirstRender';

/**
 * The services a patient (or staff for a patient) can request, for the booking forms, and the
 * label of any stored serviceType value.
 *
 * Source: the clinic's active services from GET /services/public (managed by admins in Service
 * Management). A request stores the service's English `name`; labels follow the UI language
 * (nameTh in Thai when the service has one).
 *
 * Fallback: when the list cannot be loaded or is empty, the fixed types from config/business.js
 * are offered so booking never breaks; the server accepts them too. They also give labels to
 * requests made before services were managed (e.g. 'Orthodontics').
 *
 * "Other" (not sure / something else) is always offered last.
 */

export const OTHER_SERVICE = 'Other';
export const FALLBACK_SERVICES = businessConfig.booking.serviceTypes; // [{ value, labelKey }]

const CACHE_MS = 5 * 60 * 1000;
let cache = null; // { at: number, promise: Promise<Array|null> }

const toList = (response) => {
    const list = Array.isArray(response) ? response : response?.services;
    return Array.isArray(list)
        ? list.filter((service) => typeof service?.name === 'string' && service.name.trim())
        : [];
};

/** One request per page load (refreshed after CACHE_MS); a failure is not cached. */
const loadServices = () => {
    if (!cache || Date.now() - cache.at > CACHE_MS) {
        const promise = Promise.resolve().then(() => getPublicServices()).then(toList).catch(() => {
            if (cache?.promise === promise) cache = null;
            return null;
        });
        cache = { at: Date.now(), promise };
    }
    return cache.promise;
};

/** For tests. */
export const resetBookableServicesCache = () => {
    cache = null;
};

const lower = (value) => String(value ?? '').trim().toLowerCase();

/**
 * @returns {{
 *   options: Array<{ value: string, label: string }>,  what a form's select offers
 *   loading: boolean,
 *   isFallback: boolean,                               true when the fixed list is offered
 *   labelFor: (value: string) => string                display label for a stored value
 * }}
 */
const useBookableServices = () => {
    const { t, i18n } = useTranslation();
    const [services, setServices] = useState(null); // null = loading or failed
    // Prerendered HTML (and its hydration) offers the built-in service types; the clinic's own list replaces them
    // when it arrives, without a disabled "loading" state in between
    const startedStatic = useStartedStatic();
    const [loading, setLoading] = useState(!startedStatic);

    useEffect(() => {
        let cancelled = false;
        loadServices().then((list) => {
            if (cancelled) return;
            setServices(list);
            setLoading(false);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    const isThai = i18n.language === 'th';
    const managed = useMemo(() => (services || []).filter((service) => lower(service.name) !== lower(OTHER_SERVICE)), [services]);
    const isFallback = !loading && managed.length === 0;

    const serviceLabel = useCallback(
        (service) => ((isThai && service.nameTh?.trim()) || service.name),
        [isThai],
    );

    const options = useMemo(() => {
        if (loading) return [];
        const list = isFallback
            ? FALLBACK_SERVICES.filter((service) => service.value !== OTHER_SERVICE)
                .map((service) => ({ value: service.value, label: t(service.labelKey) }))
            : managed.map((service) => ({ value: service.name, label: serviceLabel(service) }));
        return [...list, { value: OTHER_SERVICE, label: t('booking.services.other') }];
    }, [loading, isFallback, managed, serviceLabel, t]);

    const labelFor = useCallback((value) => {
        if (!value) return '';
        const service = managed.find((item) => lower(item.name) === lower(value));
        if (service) return serviceLabel(service);
        const legacy = FALLBACK_SERVICES.find((item) => lower(item.value) === lower(value));
        return legacy ? t(legacy.labelKey) : value;
    }, [managed, serviceLabel, t]);

    return { options, loading, isFallback, labelFor };
};

export default useBookableServices;
