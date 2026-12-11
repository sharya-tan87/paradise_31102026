import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Clock, Loader2, Phone, Search, SearchX } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { TextField } from '../components/auth/FormField';
import RequestStatusCard from '../components/booking/RequestStatusCard';
import ErrorNotice from '../components/ui/ErrorNotice';
import { BUTTON_PRIMARY, CARD } from '../components/ui/styles';
import { getAppointmentRequestStatus } from '../services/api';
import businessConfig from '../config/business';
import { formatThaiPhone, isValidThaiPhone, toPhoneDigits } from '../utils/phone';
import useBookableServices from '../utils/useBookableServices';
import useRouteMeta from '../utils/useRouteMeta';
import { applyServerFieldErrors } from '../utils/serverFieldErrors';

const REFERENCE_PATTERN = /^[A-Za-z0-9-]{3,50}$/;
const FIELDS = ['requestId', 'phone'];

const normalizeReference = (value) => String(value || '').trim().toUpperCase();

/** Friendly, non-alarming notice for "not found" and "too many attempts" (both are expected outcomes). */
const LookupNotice = ({ icon, title, children }) => {
    const Icon = icon;
    const { phone, phoneHref } = businessConfig.clinic;
    const { t } = useTranslation();
    return (
        <div role="alert" className="flex gap-4 rounded-xl border border-brand-light bg-brand-light/40 p-5">
            <Icon className="mt-0.5 h-6 w-6 shrink-0 text-brand" aria-hidden="true" />
            <div>
                <h2 className="font-medium text-brand-dark">{title}</h2>
                <p className="mt-1 text-body">{children}</p>
                <a
                    href={phoneHref}
                    className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-lg font-medium text-brand-dark underline underline-offset-2 transition-colors hover:decoration-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                    <Phone className="h-5 w-5" aria-hidden="true" />
                    {t('bookingStatus.call', { phone })}
                </a>
            </div>
        </div>
    );
};

/** Public page: look up a booking request by its reference number and the phone used to book. */
const BookingStatusPage = () => {
    const { t } = useTranslation();
    useRouteMeta('bookingStatus', { pageName: t('bookingStatus.pageTitle') });
    const [searchParams] = useSearchParams();
    const initialReference = normalizeReference(searchParams.get('ref'));
    const { labelFor } = useBookableServices();

    // { kind: 'found', request } | { kind: 'notFound' } | { kind: 'rateLimited', message } | { kind: 'error', error }
    const [result, setResult] = useState(null);
    const resultRef = useRef(null);

    // Move screen-reader and keyboard users to each new answer
    useEffect(() => {
        if (result) resultRef.current?.focus();
    }, [result]);

    const schema = useMemo(() => yup.object({
        requestId: yup.string().trim()
            .required(t('bookingStatus.errors.referenceRequired'))
            .matches(REFERENCE_PATTERN, t('bookingStatus.errors.referenceInvalid')),
        phone: yup.string()
            .required(t('bookingStatus.errors.phoneRequired'))
            .test('thai-phone', t('booking.errors.phone'), (value) => !value || isValidThaiPhone(value)),
    }), [t]);

    const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        mode: 'onTouched',
        defaultValues: { requestId: initialReference, phone: '' },
    });

    const onSubmit = async (data) => {
        setResult(null);
        try {
            const response = await getAppointmentRequestStatus({
                requestId: normalizeReference(data.requestId),
                phone: toPhoneDigits(data.phone),
            });
            setResult({ kind: 'found', request: response?.data || response });
        } catch (error) {
            if (error.status === 404 || error.code === 'REQUEST_NOT_FOUND') {
                setResult({ kind: 'notFound' });
            } else if (error.status === 429 || error.code === 'STATUS_RATE_LIMITED') {
                setResult({ kind: 'rateLimited', message: error.message });
            } else {
                const { matched, unmatched } = applyServerFieldErrors(error, FIELDS, setError);
                if (!matched || unmatched.length > 0) setResult({ kind: 'error', error: { message: error.message, details: unmatched } });
            }
        }
    };

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow px-4 py-12 sm:px-6 lg:px-8">
                <div className="mx-auto max-w-2xl space-y-8">
                    <div className="text-center">
                        <h1 className="mb-4 text-balance text-3xl font-bold leading-[1.35] text-brand-dark md:text-4xl">{t('bookingStatus.title')}</h1>
                        <p className="mx-auto max-w-xl text-lg text-body">{t('bookingStatus.subtitle')}</p>
                    </div>

                    <div className={`${CARD} p-6 md:p-8`}>
                        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate aria-label={t('bookingStatus.formLabel')}>
                            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                                <TextField
                                    id="status-requestId"
                                    label={t('bookingStatus.reference')}
                                    autoComplete="off"
                                    autoCapitalize="characters"
                                    spellCheck={false}
                                    maxLength={50}
                                    placeholder="REQ-2026-00001"
                                    required
                                    hint={t('bookingStatus.referenceHint')}
                                    registration={register('requestId')}
                                    error={errors.requestId}
                                />
                                <TextField
                                    id="status-phone"
                                    type="tel"
                                    inputMode="tel"
                                    autoComplete="tel"
                                    label={t('bookingStatus.phone')}
                                    placeholder={t('booking.form.phonePlaceholder')}
                                    required
                                    hint={t('bookingStatus.phoneHint')}
                                    registration={register('phone', {
                                        onChange: (event) => {
                                            event.target.value = formatThaiPhone(event.target.value);
                                        },
                                    })}
                                    error={errors.phone}
                                />
                            </div>
                            <button type="submit" disabled={isSubmitting} className={`${BUTTON_PRIMARY} w-full py-3`}>
                                {isSubmitting
                                    ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                    : <Search className="h-5 w-5" aria-hidden="true" />}
                                {isSubmitting ? t('bookingStatus.submitting') : t('bookingStatus.submit')}
                            </button>
                        </form>
                    </div>

                    <div ref={resultRef} tabIndex={-1} className="focus:outline-none">
                        {result?.kind === 'found' && <RequestStatusCard request={result.request} serviceLabel={labelFor} />}
                        {result?.kind === 'notFound' && (
                            <LookupNotice icon={SearchX} title={t('bookingStatus.notFound.title')}>
                                {t('bookingStatus.notFound.body')}
                            </LookupNotice>
                        )}
                        {result?.kind === 'rateLimited' && (
                            <LookupNotice icon={Clock} title={t('bookingStatus.rateLimitedTitle')}>
                                {result.message}
                            </LookupNotice>
                        )}
                        {result?.kind === 'error' && <ErrorNotice error={result.error} title={t('bookingStatus.errorTitle')} />}
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
};

export default BookingStatusPage;
