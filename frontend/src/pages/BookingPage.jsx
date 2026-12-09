import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { Calendar, Clock, User, Phone, Mail, FileText, Loader2, AlertCircle, Stethoscope } from 'lucide-react';
import { submitAppointmentRequest } from '../services/api';
import businessConfig, { getBookableTimeSlots, isClinicClosedOn } from '../config/business';
import { clinicNow, toLocalDateString } from '../utils/date';
import { formatThaiPhone, isValidThaiPhone, toPhoneDigits } from '../utils/phone';
import useBookableServices from '../utils/useBookableServices';
import useSession from '../utils/useSession';
import usePageTitle from '../utils/usePageTitle';
import useBookingPrefill from '../components/portal/useBookingPrefill';

const FORM_FIELDS = ['name', 'phone', 'email', 'preferredDate', 'preferredTime', 'serviceType', 'notes'];
const TIME_SLOTS = getBookableTimeSlots();

const getBookingDateRange = () => {
    const min = clinicNow();
    min.setDate(min.getDate() + businessConfig.booking.minAdvanceDays);
    const max = clinicNow();
    max.setMonth(max.getMonth() + businessConfig.booking.maxAdvanceMonths);
    return { min: toLocalDateString(min), max: toLocalDateString(max) };
};

const inputClass = (hasError) =>
    `w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-brand-light focus:border-brand outline-none transition-all bg-white ${hasError ? 'border-status-danger' : 'border-brand-light'}`;

const labelClass = 'text-text-secondary font-medium mb-2 flex items-center gap-2';

const FieldError = ({ id, error }) =>
    error ? <p id={id} role="alert" className="text-status-danger text-sm mt-1">{error.message}</p> : null;

const BookingPage = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const isPatient = useSession()?.role === 'patient';
    usePageTitle(t('header.bookAppointment'));
    const [submitError, setSubmitError] = useState(null);
    const [apiErrors, setApiErrors] = useState([]);

    const dateRange = getBookingDateRange();
    const { options: serviceOptions, loading: servicesLoading } = useBookableServices();
    const serviceValues = useMemo(() => serviceOptions.map((service) => service.value), [serviceOptions]);

    const schema = useMemo(() => yup.object({
        name: yup.string().trim()
            .required(t('booking.errors.required'))
            .min(2, t('booking.errors.nameMin'))
            .max(100, t('booking.errors.nameMax')),

        phone: yup.string()
            .required(t('booking.errors.required'))
            .test('thai-phone', t('booking.errors.phone'), (value) => !value || isValidThaiPhone(value)),

        email: yup.string().trim()
            .required(t('booking.errors.required'))
            .email(t('booking.errors.email'))
            .max(255, t('booking.errors.emailMax')),

        preferredDate: yup.string()
            .required(t('booking.errors.required'))
            .test('not-too-soon', t('booking.errors.dateTooSoon'), (value) => !value || value >= dateRange.min)
            .test('not-too-far', t('booking.errors.dateTooFar', { months: businessConfig.booking.maxAdvanceMonths }), (value) => !value || value <= dateRange.max)
            .test('open-day', t('booking.errors.dateClosed'), (value) => !value || !isClinicClosedOn(value)),

        preferredTime: yup.string()
            .required(t('booking.errors.required'))
            .oneOf(TIME_SLOTS, t('booking.errors.timeInvalid')),

        serviceType: yup.string()
            .required(t('booking.errors.required'))
            .oneOf(serviceValues, t('booking.errors.serviceInvalid')),

        notes: yup.string()
            .max(businessConfig.booking.notesMaxLength, t('booking.errors.notesMax', { max: businessConfig.booking.notesMaxLength }))
    }), [t, dateRange.min, dateRange.max, serviceValues]);

    // Errors appear once a field is left (then update live), and pressing submit shows every
    // remaining error and focuses the first one, so the button never sits disabled unexplained.
    const { register, handleSubmit, setError, getValues, setValue, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        mode: 'onTouched'
    });

    // A signed-in patient starts with their name and contact details filled in
    useBookingPrefill(isPatient, { getValues, setValue });

    const onSubmit = async (data) => {
        setSubmitError(null);
        setApiErrors([]);
        try {
            const response = await submitAppointmentRequest({
                name: data.name,
                phone: toPhoneDigits(data.phone),
                email: data.email,
                preferredDate: data.preferredDate,
                preferredTime: data.preferredTime,
                serviceType: data.serviceType,
                notes: data.notes || undefined
            });
            navigate('/booking/success', {
                state: {
                    requestId: response.requestId,
                    name: data.name,
                    date: data.preferredDate,
                    time: data.preferredTime,
                    service: data.serviceType
                }
            });
        } catch (error) {
            const fieldErrors = error.details || [];
            const unmatched = [];
            fieldErrors.forEach((detail) => {
                if (FORM_FIELDS.includes(detail.field)) {
                    setError(detail.field, { type: 'server', message: detail.message });
                } else {
                    unmatched.push(detail);
                }
            });
            setApiErrors(unmatched);
            setSubmitError(error.message || t('booking.errors.submitFallback'));
        }
    };

    return (
        <div className="min-h-screen bg-white font-prompt flex flex-col">
            <Header />

            <main className="flex-grow py-12 px-4 sm:px-6 lg:px-8 bg-white">
                <div className="max-w-2xl mx-auto">
                    <div className="text-center mb-10">
                        <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-brand-dark mb-4">
                            {t('booking.title')}
                        </h1>
                        <p className="text-lg text-text-secondary max-w-xl mx-auto">
                            {t('booking.subtitle')}
                        </p>
                        <p className="mt-3 text-sm text-text-secondary">
                            {t('bookingStatus.links.fromBookingPrompt')}{' '}
                            <Link to="/booking/status" className="inline-flex items-center min-h-[44px] rounded-md font-medium text-brand hover:text-brand-dark transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                                {t('bookingStatus.links.fromBooking')}
                            </Link>
                        </p>
                    </div>

                    <div className="bg-white rounded-xl shadow-soft border border-brand-light overflow-hidden">
                        <div className="h-2 bg-brand w-full"></div>

                        <div className="p-6 md:p-8">
                            {submitError && (
                                <div role="alert" className="mb-6 bg-white border border-status-danger rounded-lg p-4 flex items-start">
                                    <AlertCircle className="h-5 w-5 text-status-danger mt-0.5 mr-3 flex-shrink-0" aria-hidden="true" />
                                    <div>
                                        <h2 className="text-sm font-medium text-status-danger">{t('booking.errors.submitTitle')}</h2>
                                        <p className="mt-1 text-sm text-body">{submitError}</p>
                                        {apiErrors.length > 0 && (
                                            <ul className="mt-2 list-disc list-inside">
                                                {apiErrors.map((detail, index) => (
                                                    <li key={index} className="text-sm text-body">{detail.message}</li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                </div>
                            )}

                            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
                                <div>
                                    <label htmlFor="name" className={labelClass}>
                                        <User className="w-4 h-4 text-brand" aria-hidden="true" />
                                        {t('booking.form.name')} <span className="text-status-danger" aria-hidden="true">*</span>
                                    </label>
                                    <input
                                        id="name"
                                        type="text"
                                        autoComplete="name"
                                        maxLength={100}
                                        {...register('name')}
                                        placeholder={t('booking.form.namePlaceholder')}
                                        aria-invalid={errors.name ? 'true' : 'false'}
                                        aria-describedby={errors.name ? 'name-error' : undefined}
                                        className={inputClass(errors.name)}
                                    />
                                    <FieldError id="name-error" error={errors.name} />
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label htmlFor="phone" className={labelClass}>
                                            <Phone className="w-4 h-4 text-brand" aria-hidden="true" />
                                            {t('booking.form.phone')} <span className="text-status-danger" aria-hidden="true">*</span>
                                        </label>
                                        <input
                                            id="phone"
                                            type="tel"
                                            inputMode="tel"
                                            autoComplete="tel"
                                            {...register('phone', {
                                                onChange: (e) => {
                                                    e.target.value = formatThaiPhone(e.target.value);
                                                }
                                            })}
                                            placeholder={t('booking.form.phonePlaceholder')}
                                            aria-invalid={errors.phone ? 'true' : 'false'}
                                            aria-describedby={errors.phone ? 'phone-error' : undefined}
                                            className={inputClass(errors.phone)}
                                        />
                                        <FieldError id="phone-error" error={errors.phone} />
                                    </div>

                                    <div>
                                        <label htmlFor="email" className={labelClass}>
                                            <Mail className="w-4 h-4 text-brand" aria-hidden="true" />
                                            {t('booking.form.email')} <span className="text-status-danger" aria-hidden="true">*</span>
                                        </label>
                                        <input
                                            id="email"
                                            type="email"
                                            autoComplete="email"
                                            maxLength={255}
                                            {...register('email')}
                                            placeholder={t('booking.form.emailPlaceholder')}
                                            aria-invalid={errors.email ? 'true' : 'false'}
                                            aria-describedby={errors.email ? 'email-error' : undefined}
                                            className={inputClass(errors.email)}
                                        />
                                        <FieldError id="email-error" error={errors.email} />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label htmlFor="preferredDate" className={labelClass}>
                                            <Calendar className="w-4 h-4 text-brand" aria-hidden="true" />
                                            {t('booking.form.date')} <span className="text-status-danger" aria-hidden="true">*</span>
                                        </label>
                                        <input
                                            id="preferredDate"
                                            type="date"
                                            min={dateRange.min}
                                            max={dateRange.max}
                                            {...register('preferredDate')}
                                            aria-invalid={errors.preferredDate ? 'true' : 'false'}
                                            aria-describedby={errors.preferredDate ? 'preferredDate-error' : 'preferredDate-hint'}
                                            className={inputClass(errors.preferredDate)}
                                        />
                                        <p id="preferredDate-hint" className="text-sm text-text-secondary mt-1">{t('booking.form.dateHint')}</p>
                                        <FieldError id="preferredDate-error" error={errors.preferredDate} />
                                    </div>

                                    <div>
                                        <label htmlFor="preferredTime" className={labelClass}>
                                            <Clock className="w-4 h-4 text-brand" aria-hidden="true" />
                                            {t('booking.form.time')} <span className="text-status-danger" aria-hidden="true">*</span>
                                        </label>
                                        <select
                                            id="preferredTime"
                                            {...register('preferredTime')}
                                            aria-invalid={errors.preferredTime ? 'true' : 'false'}
                                            aria-describedby={errors.preferredTime ? 'preferredTime-error' : undefined}
                                            className={inputClass(errors.preferredTime)}
                                        >
                                            <option value="">{t('booking.form.timePlaceholder')}</option>
                                            {TIME_SLOTS.map((time) => (
                                                <option key={time} value={time}>{time}</option>
                                            ))}
                                        </select>
                                        <FieldError id="preferredTime-error" error={errors.preferredTime} />
                                    </div>
                                </div>

                                <div>
                                    <label htmlFor="serviceType" className={labelClass}>
                                        <Stethoscope className="w-4 h-4 text-brand" aria-hidden="true" />
                                        {t('booking.form.service')} <span className="text-status-danger" aria-hidden="true">*</span>
                                    </label>
                                    <select
                                        id="serviceType"
                                        {...register('serviceType')}
                                        disabled={servicesLoading}
                                        aria-busy={servicesLoading ? 'true' : undefined}
                                        aria-invalid={errors.serviceType ? 'true' : 'false'}
                                        aria-describedby={errors.serviceType ? 'serviceType-error' : undefined}
                                        className={`${inputClass(errors.serviceType)} min-h-[44px] disabled:cursor-wait`}
                                    >
                                        <option value="">{servicesLoading ? t('booking.form.servicesLoading') : t('booking.form.servicePlaceholder')}</option>
                                        {serviceOptions.map((service) => (
                                            <option key={service.value} value={service.value}>{service.label}</option>
                                        ))}
                                    </select>
                                    <FieldError id="serviceType-error" error={errors.serviceType} />
                                </div>

                                <div>
                                    <label htmlFor="notes" className={labelClass}>
                                        <FileText className="w-4 h-4 text-brand" aria-hidden="true" />
                                        {t('booking.form.notes')}
                                    </label>
                                    <textarea
                                        id="notes"
                                        rows="4"
                                        {...register('notes')}
                                        placeholder={t('booking.form.notesPlaceholder')}
                                        aria-invalid={errors.notes ? 'true' : 'false'}
                                        aria-describedby={errors.notes ? 'notes-error' : undefined}
                                        className={`${inputClass(errors.notes)} resize-none`}
                                    ></textarea>
                                    <FieldError id="notes-error" error={errors.notes} />
                                </div>

                                <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="w-full bg-brand text-white font-prompt font-semibold py-4 px-6 rounded-lg hover:bg-brand-dark transition-all duration-300 shadow-lg shadow-brand/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                >
                                    {isSubmitting ? (
                                        <>
                                            <Loader2 className="animate-spin h-5 w-5" aria-hidden="true" />
                                            {t('booking.form.submitting')}
                                        </>
                                    ) : (
                                        t('booking.form.submit')
                                    )}
                                </button>
                            </form>
                        </div>
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
};

export default BookingPage;
