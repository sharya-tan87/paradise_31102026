import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { LocalizedLink as Link } from '../utils/localizedRouting';
import { Calendar, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import useSession from '../utils/useSession';
import businessConfig from '../config/business';

/** Pages mark their own booking buttons with this attribute (e.g. the hero button). */
export const BOOKING_CTA_ATTRIBUTE = 'data-booking-cta';

const subscribeNever = () => () => {};
const canObserveInBrowser = () => typeof window.IntersectionObserver === 'function';

/**
 * True while one of the page's own booking buttons is on screen, so the bar does not repeat it.
 * Until the page has been measured it is also true: the prerendered HTML and the first client
 * render agree, and the bar never flashes over the hero button on load. Without
 * IntersectionObserver (old browsers, jsdom) it is false, so the bar is simply always shown.
 */
const usePageCtaInView = (barRef, pathname) => {
    // The server render and hydration assume the browser can measure (bar hidden until it has)
    const canObserve = useSyncExternalStore(subscribeNever, canObserveInBrowser, () => true);
    // null until the first report, then whether a marked button is on screen
    const [inView, setInView] = useState(null);

    useEffect(() => {
        // Checked again here: during hydration canObserve is still the server's assumption
        if (!canObserve || !canObserveInBrowser()) return undefined;
        const targets = [...document.querySelectorAll(`[${BOOKING_CTA_ATTRIBUTE}]`)];
        const visible = new Set();
        const observer = new window.IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!targets.includes(entry.target)) return;
                if (entry.isIntersecting) visible.add(entry.target);
                else visible.delete(entry.target);
            });
            setInView(visible.size > 0);
        });
        targets.forEach((target) => observer.observe(target));
        // The bar is observed as well, only so that a first report arrives on a page without marked buttons
        if (barRef.current) observer.observe(barRef.current);
        return () => observer.disconnect();
    }, [canObserve, pathname, barRef]);

    return canObserve && inView !== false;
};

// Phones and tablets only: a persistent booking action with a one-tap call button. Same audience rule as the header button.
// It steps aside (slides down, and is hidden from keyboard and screen readers) while the page's own booking button is visible.
const MobileBookingBar = () => {
    const { t } = useTranslation();
    const { pathname } = useLocation();
    const user = useSession();
    const isAuthenticated = Boolean(user?.accessToken);
    const showBookingBar = !isAuthenticated || user.role === 'patient';
    const barRef = useRef(null);
    const pageCtaInView = usePageCtaInView(barRef, pathname);

    if (!showBookingBar) return null;

    return (
        <div
            ref={barRef}
            data-testid="mobile-booking-bar"
            className={`fixed bottom-0 inset-x-0 z-40 lg:hidden flex items-center gap-3 bg-white border-t border-brand-light shadow-[0_-4px_12px_rgba(33,68,145,0.08)] px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] transition-[transform,visibility] duration-200 motion-reduce:transition-none ${pageCtaInView ? 'invisible translate-y-full' : 'visible translate-y-0'}`}
        >
            <Link
                to="/booking"
                className="flex flex-1 items-center justify-center gap-2 min-h-[48px] bg-brand text-white hover:bg-brand-dark rounded-lg font-prompt font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
                <Calendar className="h-5 w-5" aria-hidden="true" />
                <span>{t('header.bookAppointment')}</span>
            </Link>
            <a
                href={businessConfig.clinic.phoneHref}
                aria-label={`${t('contact.call_now')} ${businessConfig.clinic.phone}`}
                className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg border-2 border-brand bg-white text-brand transition-colors hover:bg-brand-light hover:text-brand-dark motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
                <Phone className="h-5 w-5" aria-hidden="true" />
            </a>
        </div>
    );
};

export default MobileBookingBar;
