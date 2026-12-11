import React, { useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Combobox, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react';
import { User, Search, Loader2, X, UserPlus, ArrowLeft } from 'lucide-react';
import Modal from './ui/Modal';
import PatientForm from './PatientForm';
import { RequiredMark, RequiredNote } from './forms/RequiredMark';
import { BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, ICON_BUTTON, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { searchPatients, getDentists, createPatient } from '../services/api';
import { personName, toDateOnly, toTime24h } from './clinical/format';
import useBookableServices from '../utils/useBookableServices';
import { APPOINTMENT_STATUSES, getStatusDefinition, nextAppointmentStatuses } from './clinical/status';

const FORM_ID = 'appointment-form';
const PATIENT_FORM_ID = 'appointment-patient-form';
const SEARCH_MIN_LENGTH = 2;
const REGISTER_NEW = '__register-new__';

// A new patient's form starts from what staff typed into the search: a phone number or a name
const patientDefaultsFrom = (query) => {
    const text = query.trim();
    if (!text) return undefined;
    if (/^[\d\s-]+$/.test(text)) return { phone: text };
    const [firstName, ...rest] = text.split(/\s+/);
    return { firstName, lastName: rest.join(' ') };
};

const OPTION_CLASS =
    'flex min-h-[44px] w-full cursor-pointer items-center gap-3 px-3 py-2 text-left ' +
    'data-[focus]:bg-brand-light data-[focus]:outline data-[focus]:outline-2 data-[focus]:-outline-offset-2 data-[focus]:outline-brand';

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
    const [resultsFor, setResultsFor] = useState(null); // the query `searchResults` answer
    const [isSearching, setIsSearching] = useState(false);
    const [submitError, setSubmitError] = useState(null);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    // 'appointment' | 'register' (inline registration of a patient not found by the search)
    const [mode, setMode] = useState('appointment');
    const [isRegistering, setIsRegistering] = useState(false);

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
    // A new appointment in a clinic with a single dentist gets that dentist preselected.
    useEffect(() => {
        if (dentists.length === 0) return;
        const current = getValues('dentistId');
        if (current) setValue('dentistId', current);
        else if (!isEditMode && dentists.length === 1) setValue('dentistId', dentists[0].id);
    }, [dentists, getValues, setValue, isEditMode]);

    // Likewise the service, when the clinic offers only one besides "Other"
    const realServices = serviceOptions.filter((service) => service.value !== 'Other');
    const onlyService = !isEditMode && realServices.length === 1 ? realServices[0].value : '';
    useEffect(() => {
        if (onlyService && !getValues('serviceType')) setValue('serviceType', onlyService);
    }, [onlyService, getValues, setValue]);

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
                if (!cancelled) {
                    setSearchResults(response?.data || []);
                    setResultsFor(query);
                }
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
            await onSubmit(toPayload(values), selectedPatient);
        } catch (error) {
            setSubmitError(error);
        }
    };

    const chooseOption = (option) => {
        if (!option) return;
        if (option === REGISTER_NEW) {
            setSubmitError(null);
            setMode('register');
            return;
        }
        selectPatient(option);
    };

    // The appointment fields keep their values while the form is swapped for the patient form
    const registerPatient = async (values) => {
        setIsRegistering(true);
        setSubmitError(null);
        try {
            const response = await createPatient(values);
            selectPatient(response.data);
            setMode('appointment');
        } catch (error) {
            setSubmitError(error);
        } finally {
            setIsRegistering(false);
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
    const showNoResults = canSearch && resultsFor === query && !isSearching && visibleResults.length === 0;

    const footer = mode === 'register' ? (
        <>
            <button type="button" onClick={() => setMode('appointment')} className={`${BUTTON_SECONDARY} sm:mr-auto`} disabled={isRegistering}>
                <ArrowLeft size={18} aria-hidden="true" />
                {t('clinicalFlow.appointment.backToAppointment')}
            </button>
            <button type="submit" form={PATIENT_FORM_ID} disabled={isRegistering} className={BUTTON_PRIMARY}>
                {isRegistering && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {t('createRequest.createAndContinue')}
            </button>
        </>
    ) : confirmingDelete ? (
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

    if (mode === 'register') {
        return (
            <Modal open onClose={onClose} title={t('patientsPage.modal.createTitle')} error={submitError} footer={footer} size="lg">
                <p className="mb-4 text-sm text-body">{t('clinicalFlow.appointment.registerIntro')}</p>
                <PatientForm
                    compact
                    formId={PATIENT_FORM_ID}
                    defaultValues={patientDefaultsFrom(searchQuery)}
                    onSubmit={registerPatient}
                    onCancel={() => setMode('appointment')}
                    isLoading={isRegistering}
                />
            </Modal>
        );
    }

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
                <RequiredNote />
                <input type="hidden" {...register('patientHN')} />
                <div>
                    {selectedPatient
                        ? <p className={LABEL}>{t('appointmentForm.patientLabel')}<RequiredMark /></p>
                        : <label htmlFor={fieldId('patient')} className={LABEL}>{t('appointmentForm.patientLabel')}<RequiredMark /></label>}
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
                        <Combobox value={null} onChange={chooseOption}>
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" aria-hidden="true" />
                                <ComboboxInput
                                    id={fieldId('patient')}
                                    type="search"
                                    displayValue={() => searchQuery}
                                    onChange={(event) => setSearchQuery(event.target.value)}
                                    placeholder={t('appointmentForm.searchPlaceholder')}
                                    className={`${inputClass('patientHN')} pl-10`}
                                    aria-required="true"
                                    aria-invalid={errors.patientHN ? 'true' : 'false'}
                                    aria-describedby={describedBy('patientHN')}
                                    autoComplete="off"
                                />
                                {isSearching && (
                                    <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-brand" aria-hidden="true" />
                                )}
                                {(visibleResults.length > 0 || showNoResults) && (
                                    <ComboboxOptions className="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-brand-light bg-white py-1 shadow-soft focus:outline-none">
                                        {visibleResults.map((patient) => (
                                            <ComboboxOption key={patient.hn} value={patient} className={OPTION_CLASS}>
                                                <User size={16} className="shrink-0 text-brand" aria-hidden="true" />
                                                <span>
                                                    <span className="block font-medium text-brand-dark">{personName(patient)}</span>
                                                    <span className="block text-sm text-body">{patient.hn} • {patient.phone}</span>
                                                </span>
                                            </ComboboxOption>
                                        ))}
                                        {showNoResults && (
                                            <ComboboxOption value={REGISTER_NEW} className={`${OPTION_CLASS} font-medium text-brand-dark`}>
                                                <UserPlus size={16} className="shrink-0 text-brand" aria-hidden="true" />
                                                {t('clinicalFlow.appointment.noPatients')}
                                            </ComboboxOption>
                                        )}
                                    </ComboboxOptions>
                                )}
                            </div>
                        </Combobox>
                    )}
                    {fieldError('patientHN')}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                        <label htmlFor={fieldId('appointmentDate')} className={LABEL}>{t('appointmentForm.dateLabel')}<RequiredMark /></label>
                        <input
                            id={fieldId('appointmentDate')}
                            type="date"
                            aria-required="true"
                            {...register('appointmentDate')}
                            className={inputClass('appointmentDate')}
                            aria-describedby={describedBy('appointmentDate')}
                        />
                        {fieldError('appointmentDate')}
                    </div>
                    <div>
                        <label htmlFor={fieldId('startTime')} className={LABEL}>{t('appointmentForm.startLabel')}<RequiredMark /></label>
                        <input
                            id={fieldId('startTime')}
                            type="time"
                            aria-required="true"
                            {...register('startTime')}
                            className={inputClass('startTime')}
                            aria-describedby={describedBy('startTime')}
                        />
                        {fieldError('startTime')}
                    </div>
                    <div>
                        <label htmlFor={fieldId('endTime')} className={LABEL}>{t('appointmentForm.endLabel')}<RequiredMark /></label>
                        <input
                            id={fieldId('endTime')}
                            type="time"
                            aria-required="true"
                            {...register('endTime')}
                            className={inputClass('endTime')}
                            aria-describedby={describedBy('endTime')}
                        />
                        {fieldError('endTime')}
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                        <label htmlFor={fieldId('serviceType')} className={LABEL}>{t('appointmentForm.serviceTypeLabel')}<RequiredMark /></label>
                        <select
                            id={fieldId('serviceType')}
                            aria-required="true"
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
 * Create / edit an appointment. `onSubmit(payload, patient)` and `onDelete()` must return promises;
 * a rejection ({ message, details }) is shown inside the modal and keeps it open.
 * The patient search is a combobox; "no patients found" offers to register the patient inline.
 * A dentist creating an appointment is always the assigned dentist.
 */
const AppointmentFormModal = ({ isOpen, initialData = null, isEditMode = false, ...props }) => (
    isOpen ? <AppointmentFormDialog initialData={initialData} isEditMode={isEditMode} {...props} /> : null
);

export default AppointmentFormModal;
