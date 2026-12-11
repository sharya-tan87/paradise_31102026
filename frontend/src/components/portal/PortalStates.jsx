import React from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * Visual loading placeholder for one section. It is hidden from assistive technology: the page
 * announces loading once (one polite live region) and each loading region sets aria-busy, so
 * several sections loading together do not each announce.
 */
export const SectionLoading = ({ label }) => {
    const { t } = useTranslation();
    return (
        <div aria-hidden="true" data-testid="section-loading" className="flex items-center justify-center gap-3 py-10 text-brand">
            <Loader2 className="h-6 w-6 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <span className="text-body">{label || t('patientDashboard.loading')}</span>
        </div>
    );
};

/** Calm empty / not-yet-available message with an optional icon and action. */
export const EmptyState = ({ icon: Icon, children, action = null }) => (
    <div className="rounded-xl border border-dashed border-brand-light px-4 py-8 text-center text-body">
        {Icon && (
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-light text-brand" aria-hidden="true">
                <Icon className="h-6 w-6" />
            </span>
        )}
        <p>{children}</p>
        {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
);
