/**
 * Accessible modal shell built on Headless UI `Dialog`.
 * Provides role="dialog" + aria-modal, a labelled title, focus trap, Escape / backdrop-click
 * close, a close button, a scrollable body, an optional footer and an in-modal error area.
 *
 * Props
 *   open      boolean                       whether the modal is shown
 *   onClose   () => void                    called on Escape, backdrop click and the close button
 *   title     ReactNode                     heading; also the dialog's accessible name
 *   children  ReactNode                     body content (scrolls when taller than the viewport)
 *   footer    ReactNode   (optional)        action row pinned under the body, e.g. Cancel / Save.
 *                                           A submit button here targets its form with
 *                                           <form id="x"> + <button type="submit" form="x">.
 *   error     string | { message, details } | null   (optional)
 *                                           shown at the top of the body with role="alert";
 *                                           `details` is the API's [{ field, message }] list
 *                                           When it appears or changes it is scrolled into view and
 *                                           focused, so keyboard and screen-reader users land on it.
 *   size      'sm' | 'md' | 'lg' | 'xl'     (optional, default 'md') maximum width
 *
 * Initial focus: an element marked `data-autofocus` in the body, else the first enabled form
 * field, else Headless UI's default (the dialog itself).
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import { AlertCircle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ICON_BUTTON, MODAL_TITLE } from './styles';

const SIZE_CLASSES = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
};

const FIELD_SELECTOR = [
    'input:not([type="hidden"]):not([disabled]):not([readonly])',
    'select:not([disabled])',
    'textarea:not([disabled]):not([readonly])',
].join(', ');

const errorParts = (error) => ({
    message: typeof error === 'string' ? error : error?.message,
    details: typeof error === 'object' && Array.isArray(error?.details) ? error.details : [],
});

const ModalError = React.forwardRef(({ error }, ref) => {
    const { message, details } = errorParts(error);
    if (!message && details.length === 0) return null;

    return (
        <div
            ref={ref}
            role="alert"
            tabIndex={-1}
            className="mb-5 flex gap-3 rounded-lg border border-status-danger/40 bg-white p-4 text-sm text-status-danger scroll-mt-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-status-danger"
        >
            <AlertCircle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
                {message && <p className="font-medium">{message}</p>}
                {details.length > 0 && (
                    <ul className="mt-1 list-disc pl-5">
                        {details.map((detail, index) => (
                            <li key={`${detail.field || 'detail'}-${index}`}>{detail.message}</li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
});
ModalError.displayName = 'ModalError';

const Modal = ({ open, onClose, title, children, footer = null, error = null, size = 'md' }) => {
    const { t } = useTranslation();
    const bodyRef = useRef(null);
    const errorRef = useRef(null);

    // Headless UI reads `initialFocus.current` when the dialog opens (after the body is in the DOM);
    // null falls back to its default focus target.
    const initialFocus = useMemo(
        () => ({
            get current() {
                const body = bodyRef.current;
                return body?.querySelector('[data-autofocus]') || body?.querySelector(FIELD_SELECTOR) || null;
            },
        }),
        [],
    );

    const { message: errorMessage, details: errorDetails } = errorParts(error);
    const errorKey = errorMessage || errorDetails.length > 0 ? `${errorMessage || ''}|${JSON.stringify(errorDetails)}` : '';

    // A new or changed error is brought into view inside the scrolling body and focused
    useEffect(() => {
        if (!open || !errorKey) return;
        const node = errorRef.current;
        if (!node) return;
        node.scrollIntoView?.({ block: 'nearest' });
        node.focus({ preventScroll: true });
    }, [open, errorKey]);

    return (
        <Dialog open={Boolean(open)} onClose={onClose} initialFocus={initialFocus} className="relative z-50">
            <DialogBackdrop className="fixed inset-0 bg-brand-dark/40" />
            <div className="fixed inset-0 flex w-screen items-center justify-center p-4">
                <DialogPanel
                    className={`flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-xl border border-brand-light bg-white shadow-soft ${SIZE_CLASSES[size] || SIZE_CLASSES.md}`}
                >
                    <div className="flex shrink-0 items-start justify-between gap-4 border-b border-brand-light px-5 py-4 sm:px-6">
                        <DialogTitle className={MODAL_TITLE}>{title}</DialogTitle>
                        <button
                            type="button"
                            onClick={onClose}
                            className={`${ICON_BUTTON} -mr-2 -mt-1 shrink-0`}
                            aria-label={t('modal.close')}
                        >
                            <X size={24} aria-hidden="true" />
                        </button>
                    </div>

                    <div ref={bodyRef} className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
                        <ModalError ref={errorRef} error={error} />
                        {children}
                    </div>

                    {footer && (
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-brand-light bg-white px-5 py-4 sm:px-6">
                            {footer}
                        </div>
                    )}
                </DialogPanel>
            </div>
        </Dialog>
    );
};

export default Modal;
