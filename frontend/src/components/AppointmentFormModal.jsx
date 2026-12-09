import React, { useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { User, Search, Loader2, X } from 'lucide-react';
import Modal from './ui/Modal';
import { BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, ICON_BUTTON, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { searchPatients, getDentists } from '../services/api';
import { personName, toDateOnly, toTime24h } from './clinical/format';
import useBookableServices from '../utils/useBookableServices';
import { APPOINTMENT_STATUSES, getStatusDefinition, nextAppointmentStatuses } from './clinical/status';

const FORM_ID = 'appointment-form';
const SEARCH_MIN_LENGTH = 2;

const EMPTY_VALUES = {
    patientHN: '',
    appointmentDate: '',
    startTime: '',
    endTime: '',
    serviceType: '',
    dentistId: '',
    status: 'scheduled',
    notes: '',
};

const toFormValues = (initialData, fixedDentistId) => ({
    ...EMPTY_VALUES,
    patientHN: initialData?.patient?.hn || initialData?.patientHN || '',
    appointmentDate: toDateOnly(initialData?.appointmentDate),
    startTime: toTime24h(initialData?.startTime),
    endTime: toTime24h(initialData?.endTime),
    serviceType: initialData?.serviceType || '',
    dentistId: fixedDentistId || initialData?.dentistId || '',
    status: initialData?.status || 'scheduled',
    notes: initialData?.notes || '',
});

// Only the fields accepted by POST/PATCH /appointments; "any dentist" is null
const toPayload = (values) => ({
    patientHN: values.patientHN,
    appointmentDate: values.appointmentDate,
    startTime: values.startTime,
    endTime: values.endTime,
    serviceType: values.serviceType,
    dentistId: values.dentistId || null,
    status: values.status,
    notes: values.notes.trim(),
});

// Mounted only while open: every open starts from `initialData` alone, nothing carries over
const AppointmentFormDialog = ({ onClose, onSubmit, onDelete, initialData, isEditMode, userRole, currentUserId }) => {
    const { t } = useTranslation();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;

    const isDentistFixed = userRole === 'dentist' && !isEditMode;
    const fixedDentistId = isDentistFixed ? currentUserId : null;

    const [dentists, setDentists] = useState([]);
    const [selectedPatient, setSelectedPatient] = useState(initialData?.patient || null);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);
    const [submitError, setSubmitError] = useState(null);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);

    // An appointment keeps the service it was booked with even when that service is no longer
    // offered (renamed, deactivated, or an old fixed type), so it is always one of the options.
    const { options: serviceOptions, labelFor: serviceLabelFor } = useBookableServices();
    const initialService = initialData?.serviceType || '';
    const serviceChoices = initialService && !serviceOptions.some((service) => service.value === initialService)
        ? [{ value: initialService, label: serviceLabelFor(initialService) }, ...serviceOptions]
        : serviceOptions;

    const schema = useMemo(() => yup.object({
        patientHN: yup.string().required(t('appointmentForm.errors.patientRequired')),
        appointmentDate: yup.string().required(t('appointmentForm.errors.dateRequired')),
        startTime: yup.string().required(t('appointmentForm.errors.startTimeRequired')),
        endTime: yup.string()
            .required(t('appointmentForm.errors.endTimeRequired'))
            .test('is-after-start', t('appointmentForm.errors.endTimeAfterStart'), function isAfterStart(value) {
                const { startTime } = this.parent;
                return !startTime || !value || value > startTime;
            }),
        serviceType: yup.string().required(t('appointmentForm.errors.serviceTypeRequired')),
        dentistId: yup.string(),
        status: yup.string().oneOf(APPOINTMENT_STATUSES),
        notes: yup.string().max(1000, t('appointmentForm.errors.notesTooLong')),
    }), [t]);

    const { register, handleSubmit, setValue, getValues, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: toFormValues(initialData, fixedDentistId),
    });

    useEffect(() => {
        let cancelled = false;
        getDentists()
            .then((response) => {
                if (!cancelled) setDentists(response?.data || []);
            })
            .catch((error) => {
                if (!cancelled) setSubmitError(error);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    // The <select> mounts before its dentist options arrive, so the browser drops the preset value;
    // re-apply it once the options exist (otherwise saving an edit would silently clear the dentist).
    useEffect(() => {
        if (dentists.length === 0) return;
        const current = getValues('dentistId');
        if (current) setValue('dentistId', current);
    }, [dentists, getValues, setValue]);

    const query = searchQuery.trim();
    const canSearch = !selectedPatient && query.length >= SEARCH_MIN_LENGTH;
    const visibleResults = canSearch ? searchResults : [];

    useEffect(() => {
        if (!canSearch) return undefined;
        let cancelled = false;
        const timeoutId = setTimeout(async () => {
            setIsSearching(true);
            try {
                const response = await searchPatients({ search: query, limit: 10 });
                if (!cancelled) setSearchResults(response?.data || []);
            } catch (error) {
                if (!cancelled) setSubmitError(error);
            } finally {
                if (!cancelled) setIsSearching(false);
            }
        }, 400);
        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
        };
    }, [query, canSearch]);

    const selectPatient = (patient) => {
        setSelectedPatient(patient);
        setValue('patientHN', patient.hn, { shouldValidate: true });
        setSearchQuery('');
    };

    const clearPatient = () => {
        setSelectedPatient(null);
        setValue('patientHN', '');
    };

    const submit = async (values) => {
        setSubmitError(null);
        try {
            await onSubmit(toPayload(values));
        } catch (error) {
            setSubmitError(error);
        }
    };

    const checkIn = () => {
        setValue('status', 'confirmed');
        handleSubmit(submit)();
    };

    const confirmDelete = async () => {
        setSubmitError(null);
        setIsDeleting(true);
        try {
            await onDelete();
        } catch (error) {
            setSubmitError(error);
        } finally {
            setIsDeleting(false);
        }
    };

    const inputClass = (name) => `${INPUT} ${errors[name] ? INPUT_INVALID : ''}`;
    const fieldError = (name) => errors[name] && (
        <p id={`${fieldId(name)}-error`} className={FIELD_ERROR}>{errors[name].message}</p>
    );
    const describedBy = (name) => (errors[name] ? `${fieldId(name)}-error` : undefined);

    const canCheckIn = isEditMode && initialData?.status === 'scheduled';
    const busy = isSubmitting || isDeleting;

    const footer = confirmingDelete ? (
        <>
            <p className="mr-auto text-sm text-body">{t('appointmentForm.deleteConfirm')}</p>
            <button type="button" className={BUTTON_SECONDARY} onClick={() => setConfirmingDelete(false)} disabled={busy}>
                {t('common.cancel')}
            </button>
            <button type="button" className={BUTTON_DANGER} onClick={confirmDelete} disabled={busy}>
                {isDeleting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {t('appointmentForm.deleteButton')}
            </button>
        </>
    ) : (
        <>
            {isEditMode && onDelete && (
                <button type="button" className={`${BUTTON_DANGER} sm:mr-auto`} onClick={() => setConfirmingDelete(true)} disabled={busy}>
                    {t('appointmentForm.deleteButton')}
                </button>
            )}
            <button type="button" onClick={onClose} className={BUTTON_SECONDARY} disabled={busy}>
                {t('common.cancel')}
            </button>
            {canCheckIn && (
                <button type="button" onClick={checkIn} className={BUTTON_SECONDARY} disabled={busy}>
                    {t('common.checkIn')}
                </button>
            )}
            <button type="submit" form={FORM_ID} disabled={busy} className={BUTTON_PRIMARY}>
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {isEditMode ? t('common.save') : t('common.confirm')}
            </button>
        </>
    );

    const fixedDentist = dentists.find((dentist) => dentist.id === fixedDentistId);

    return (
        <Modal
            open
            onClose={onClose}
            title={isEditMode ? t('appointmentForm.editTitle') : t('appointmentForm.newTitle')}
            error={submitError}
            footer={footer}
            size="lg"
        >
            <form id={FORM_ID} onSubmit={handleSubmit(submit)} className="space-y-5" noValidate>
                <input type="hidden" {...register('patientHN')} />
                <div>
                    {selectedPatient
                        ? <p className={LABEL}>{t('appointmentForm.patientLabel')}</p>
                        : <label htmlFor={fieldId('patient')} className={LABEL}>{t('appointmentForm.patientLabel')}</label>}
                    {selectedPatient ? (
                        <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-light bg-brand-light/40 p-3">
                            <div className="flex items-center gap-3">
                                <span className="rounded-full bg-white p-2 text-brand" aria-hidden="true">
                                    <User size={18} />
                                </span>
                                <div>
                                    <p className="font-medium text-brand-dark">{personName(selectedPatient)}</p>
                                    <p className="text-sm text-body">HN: {selectedPatient.hn}</p>
                                </div>
                            </div>
                            {!isEditMode && (
                                <button
                                    type="button"
                                    onClick={clearPatient}
                                    className={ICON_BUTTON}
                                    aria-label={t('appointmentForm.changePatient')}
                                >
                                    <X size={20} aria-hidden="true" />
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" aria-hidden="true" />
                            <input
                                id={fieldId('patient')}
                                type="search"
                                value={searchQuery}
                                onChange={(event) => setSearchQuery(event.target.value)}
                                placeholder={t('appointmentForm.searchPlaceholder')}
                                className={`${inputClass('patientHN')} pl-10`}
                                aria-invalid={errors.patientHN ? 'true' : 'false'}
                                aria-describedby={describedBy('patientHN')}
                                autoComplete="off"
                            />
                            {isSearching && (
                                <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-brand" aria-hidden="true" />
                            )}
                            {visibleResults.length > 0 && (
                                <ul className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-brand-light bg-white py-1 shadow-soft">
                                    {visibleResults.map((patient) => (
                                        <li key={patient.hn}>
                                            <button
                                                type="button"
                                                onClick={() => selectPatient(patient)}
                                                className="flex min-h-[44px] w-full items-center gap-3 px-3 py-2 text-left hover:bg-brand-light focus:bg-brand-light focus:outline-none"
                                            >
                                                <User size={16} className="shrink-0 text-brand" aria-hidden="true" />
                                                <span>
                                                    <span className="block font-medium text-brand-dark">{personName(patient)}</span>
                                                    <span className="block text-sm text-body">{patient.hn} • {patient.phone}</span>
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                    {fieldError('patientHN')}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                        <label htmlFor={fieldId('appointmentDate')} className={LABEL}>{t('appointmentForm.dateLabel')}</label>
                        <input
                            id={fieldId('appointmentDate')}
                            type="date"
                            {...register('appointmentDate')}
                            className={inputClass('appointmentDate')}
                            aria-describedby={describedBy('appointmentDate')}
                        />
                        {fieldError('appointmentDate')}
                    </div>
                    <div>
                        <label htmlFor={fieldId('startTime')} className={LABEL}>{t('appointmentForm.startLabel')}</label>
                        <input
                            id={fieldId('startTime')}
                            type="time"
                            {...register('startTime')}
                            className={inputClass('startTime')}
                            aria-describedby={describedBy('startTime')}
                        />
                        {fieldError('startTime')}
                    </div>
                    <div>
                        <label htmlFor={fieldId('endTime')} className={LABEL}>{t('appointmentForm.endLabel')}</label>
                        <input
                            id={fieldId('endTime')}
                            type="time"
                            {...register('endTime')}
                            className={inputClass('endTime')}
                            aria-describedby={describedBy('endTime')}
                        />
                        {fieldError('endTime')}
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                        <label htmlFor={fieldId('serviceType')} className={LABEL}>{t('appointmentForm.serviceTypeLabel')}</label>
                        <select
                            id={fieldId('serviceType')}
                            {...register('serviceType')}
                            className={inputClass('serviceType')}
                            aria-describedby={describedBy('serviceType')}
                        >
                            <option value="">{t('appointmentForm.selectServicePlaceholder')}</option>
                            {serviceChoices.map((service) => (
                                <option key={service.value} value={service.value}>{service.label}</option>
                            ))}
                        </select>
                        {fieldError('serviceType')}
                    </div>
                    <div>
                        {isDentistFixed ? (
                            <>
                                <p className={LABEL}>{t('appointmentForm.dentistLabel')}</p>
                                <input type="hidden" {...register('dentistId')} />
                                <p className={`${INPUT} flex items-center bg-brand-light/30`}>
                                    {personName(fixedDentist) || t('appointmentForm.assignedToYou')}
                                </p>
                            </>
                        ) : (
                            <>
                                <label htmlFor={fieldId('dentistId')} className={LABEL}>{t('appointmentForm.dentistLabel')}</label>
                                <select id={fieldId('dentistId')} {...register('dentistId')} className={inputClass('dentistId')}>
                                    <option value="">{t('appointmentForm.anyDentist')}</option>
                                    {dentists.map((dentist) => (
                                        <option key={dentist.id} value={dentist.id}>{personName(dentist)}</option>
                                    ))}
                                </select>
                            </>
                        )}
                    </div>
                </div>

                {isEditMode && (
                    <div>
                        <label htmlFor={fieldId('status')} className={LABEL}>{t('appointmentForm.statusLabel')}</label>
                        <select id={fieldId('status')} {...register('status')} className={inputClass('status')}>
                            {nextAppointmentStatuses(initialData?.status).map((status) => (
                                <option key={status} value={status}>{t(getStatusDefinition('appointment', status).labelKey)}</option>
                            ))}
                        </select>
                    </div>
                )}

                <div>
                    <label htmlFor={fieldId('notes')} className={LABEL}>{t('appointmentForm.notesLabel')}</label>
                    <textarea
                        id={fieldId('notes')}
                        {...register('notes')}
                        rows={3}
                        className={inputClass('notes')}
                        placeholder={t('appointmentForm.notesPlaceholder')}
                        aria-describedby={describedBy('notes')}
                    />
                    {fieldError('notes')}
                </div>
            </form>
        </Modal>
    );
};

/**
 * Create / edit an appointment. `onSubmit(payload)` and `onDelete()` must return promises;
 * a rejection ({ message, details }) is shown inside the modal and keeps it open.
 * A dentist creating an appointment is always the assigned dentist.
 */
const AppointmentFormModal = ({ isOpen, initialData = null, isEditMode = false, ...props }) => (
    isOpen ? <AppointmentFormDialog initialData={initialData} isEditMode={isEditMode} {...props} /> : null
);

export default AppointmentFormModal;
