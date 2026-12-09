import React from 'react';
import { Link } from 'react-router-dom';
import { Calendar } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import useSession from '../utils/useSession';

// Phones and tablets only: one persistent booking action. Same audience rule as the header button.
const MobileBookingBar = () => {
    const { t } = useTranslation();
    const user = useSession();
    const isAuthenticated = Boolean(user?.accessToken);
    const showBookingBar = !isAuthenticated || user.role === 'patient';

    if (!showBookingBar) return null;

    return (
        <div className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-white border-t border-brand-light shadow-[0_-4px_12px_rgba(33,68,145,0.08)] px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <Link
                to="/booking"
                className="flex items-center justify-center gap-2 w-full min-h-[48px] bg-brand text-white hover:bg-brand-dark rounded-lg font-prompt font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
                <Calendar className="h-5 w-5" aria-hidden="true" />
                <span>{t('header.bookAppointment')}</span>
            </Link>
        </div>
    );
};

export default MobileBookingBar;
