import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LocalizedLink as Link, LocalizedNavigate as Navigate } from '../utils/localizedRouting';
import { useTranslation } from 'react-i18next';
import { CheckCircle, Copy, Home, Search, UserRound } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/ui/styles';
import useBookableServices from '../utils/useBookableServices';
import useRouteMeta from '../utils/useRouteMeta';
import useSession from '../utils/useSession';
import { getDashboardPath } from '../utils/routes';

// The confirmation arrives as router state, which a reload keeps but a new tab or a restored
// session does not. A copy in sessionStorage (this tab only) keeps the reference on screen.
const LAST_BOOKING_KEY = 'pdcms.lastBookingRequest';
// submittedAt: when this tab first showed the confirmation (ms), stored with the copy
const SUMMARY_FIELDS = ['requestId', 'name', 'date', 'time', 'service', 'submittedAt'];
// Within this time the page is the confirmation of a request just sent; later (a bookmark, a tab
// left open, a restored session) it is shown as "your last request", not announced as new
const RECENT_FOR_MS = 30 * 60 * 1000;

const pickSummary = (source) =>
    Object.fromEntries(SUMMARY_FIELDS.filter((field) => source?.[field]).map((field) => [field, source[field]]));

const readStoredBooking = () => {
    try {
        return JSON.parse(window.sessionStorage.getItem(LAST_BOOKING_KEY) || 'null');
    } catch {
        return null;
    }
};

const storeBooking = (booking) => {
    try {
        window.sessionStorage.setItem(LAST_BOOKING_KEY, JSON.stringify(booking));
    } catch {
        // Storage full or disabled: the page still works from router state
    }
};

/**
 * Router state when present (and remembered for later), otherwise the copy saved in this tab.
 * `isRecent` is false once the request is older than RECENT_FOR_MS (or its time is unknown).
 */
const useBookingConfirmation = (state) => {
    const [booking] = useState(() => {
        let summary = {};
        if (state?.requestId) {
            // Router state survives a reload, so keep the time of the first arrival for the same request
            const stored = readStoredBooking();
            const firstSeen = stored?.requestId === state.requestId ? Number(stored.submittedAt) : NaN;
            summary = { ...pickSummary(state), submittedAt: firstSeen || Date.now() };
            storeBooking(summary);
        } else {
            const stored = readStoredBooking();
            if (stored?.requestId) summary = pickSummary(stored);
        }
        const age = Date.now() - Number(summary.submittedAt);
        return { ...summary, isRecent: age >= 0 && age < RECENT_FOR_MS };
    });
    return booking;
};

const SummaryRow = ({ label, value }) => (
    <div className="flex justify-between items-center gap-4">
        <dt className="text-body">{label}:</dt>
        <dd className="font-medium text-brand-dark text-right">{value}</dd>
    </div>
);

const BookingSuccessPage = () => {
    const { t, i18n } = useTranslation();
    useRouteMeta('bookingSuccess', { pageName: t('pageTitles.bookingSuccess') });
    const location = useLocation();
    const isPatient = useSession()?.role === 'patient';

    const { requestId, name, date, time, service, isRecent } = useBookingConfirmation(location.state);
    const { labelFor } = useBookableServices();
    // 'copied' | 'failed' | null, announced through the live region next to the button
    const [copyStatus, setCopyStatus] = useState(null);

    // Opened directly with nothing to confirm (bookmark, or a new tab)
    if (!requestId) {
        return <Navigate to="/booking" replace />;
    }

    const formatDate = (dateString) => {
        const [year, month, day] = dateString.split('-').map(Number);
        return new Date(year, month - 1, day).toLocaleDateString(i18n.language === 'th' ? 'th-TH' : 'en-GB', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
    };

    const copyReference = async () => {
        try {
            if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
            await navigator.clipboard.writeText(requestId);
            setCopyStatus('copied');
        } catch {
            setCopyStatus('failed');
        }
    };

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow container mx-auto px-4 py-12 flex items-center justify-center">
                <div className="max-w-2xl w-full text-center">
                    {/* Plays once on arrival */}
                    <div className="mb-8 motion-safe:animate-fade-in-up">
                        <div className="inline-flex items-center justify-center w-24 h-24 bg-brand-light rounded-full">
                            <CheckCircle className="h-16 w-16 text-brand" aria-hidden="true" />
                        </div>
                    </div>

                    <h1 className="text-brand-dark font-bold leading-[1.35] text-3xl md:text-4xl mb-4">
                        {isRecent ? t('booking.successPage.title') : t('booking.successPage.lastRequestTitle')}
                    </h1>

                    <p className="text-body text-lg mb-8">
                        {t('booking.successPage.subTitle')}
                    </p>

                    {/* Reference ID */}
                    <div className="bg-white border-2 border-brand rounded-xl p-6 mb-8 inline-block w-full max-w-md shadow-soft">
                        <p className="text-body font-medium text-lg">
                            {t('booking.successPage.reference')}
                        </p>
                        <p className="text-brand-dark font-semibold tracking-tight text-2xl mt-2 break-all">
                            {requestId}
                        </p>
                        <p className="mt-3 text-sm text-body">
                            {t('booking.successPage.keepReference')}
                        </p>
                        <button type="button" onClick={copyReference} className={`${BUTTON_SECONDARY} mt-4`}>
                            <Copy className="h-5 w-5" aria-hidden="true" />
                            {t('booking.successPage.copyReference')}
                        </button>
                        <p aria-live="polite" className="mt-2 min-h-[1.25rem] text-sm text-brand-dark">
                            {copyStatus === 'copied' && t('booking.successPage.copied')}
                            {copyStatus === 'failed' && t('booking.successPage.copyFailed')}
                        </p>
                    </div>

                    {/* Appointment Summary - Only show if we have data */}
                    {(name || date || time || service) && (
                        <div className="bg-white border border-brand-light rounded-xl p-6 mb-8 text-left shadow-soft max-w-md mx-auto">
                            <h2 className="text-brand-dark font-medium text-xl mb-4 pb-2 border-b border-brand-light">
                                {t('booking.successPage.summaryTitle')}
                            </h2>
                            <dl className="space-y-4">
                                {name && <SummaryRow label={t('booking.successPage.name')} value={name} />}
                                {date && <SummaryRow label={t('booking.successPage.date')} value={formatDate(date)} />}
                                {time && <SummaryRow label={t('booking.successPage.time')} value={time} />}
                                {service && <SummaryRow label={t('booking.successPage.service')} value={labelFor(service)} />}
                            </dl>
                        </div>
                    )}

                    {/* Next Steps */}
                    <div className="bg-brand-light/30 border border-brand-light rounded-xl p-6 mb-8 max-w-md mx-auto">
                        <h2 className="text-brand-dark font-medium text-lg mb-2">
                            {t('booking.successPage.nextStepsTitle')}
                        </h2>
                        <p className="text-body">
                            {t('booking.successPage.nextStepsMessage')}
                        </p>
                        <Link
                            to={`/booking/status?ref=${encodeURIComponent(requestId)}`}
                            className="mt-3 inline-flex items-center gap-2 min-h-[44px] rounded-md font-medium text-brand-dark underline underline-offset-2 hover:decoration-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        >
                            <Search className="w-5 h-5" aria-hidden="true" />
                            {t('bookingStatus.links.fromSuccess')}
                        </Link>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                        {isPatient && (
                            <Link to={getDashboardPath('patient')} className={`${BUTTON_PRIMARY} px-8 py-3`}>
                                <UserRound className="w-5 h-5" aria-hidden="true" />
                                {t('booking.successPage.backToAccount')}
                            </Link>
                        )}
                        <Link to="/" className={`${isPatient ? BUTTON_SECONDARY : BUTTON_PRIMARY} px-8 py-3`}>
                            <Home className="w-5 h-5" aria-hidden="true" />
                            {t('booking.successPage.returnHome')}
                        </Link>
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
};

export default BookingSuccessPage;
