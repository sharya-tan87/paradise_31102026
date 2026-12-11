import React, { useEffect, useId, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Loader2, Save, Search, User, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import PatientForm from './PatientForm';
import { RequiredMark, RequiredNote } from './forms/RequiredMark';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { createAppointment, createPatient, getDentists, searchPatients } from '../services/api';
import { clinicNow, todayLocal } from '../utils/date';
import { addMinutesToTime, formatDate, personName } from './clinical/format';
import useBookableServices from '../utils/useBookableServices';
import businessConfig, { getBookableTimeSlots, isClinicClosedOn } from '../config/business';

const FORM_ID = 'walk-in-form';
const PATIENT_FORM_ID = 'walk-in-patient-form';
const SEARCH_MIN_LENGTH = 2;
const NOTES_MAX_LENGTH = businessConfig.booking.notesMaxLength;
const SLOT_MINUTES = businessConfig.booking.slotMinutes;
const TIME_SLOTS = getBookableTimeSlots();

// The slot the patient is arriving in: the latest slot that has started, else the first of the day
const currentSlot = () => {
    const now = clinicNow();
    const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const started = TIME_SLOTS.filter((slot) => slot <= current);
    return started.length > 0 ? started[started.length - 1] : TIME_SLOTS[0];
};

const initialAppointment = () => ({
    appointmentDate: todayLocal(),
    startTime: currentSlot(),
    serviceType: '',
    dentistId: '',
    notes: '',
});

// Mounted only while open, so each open starts at the patient search with empty fields
const CreateRequestDialog = ({ onClose, onSuccess }) => {
    const { t, i18n } = useTranslation();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;

    // step: 'existing' | 'new' | 'appointment'
    const [step, setStep] = useState('existing');
    const [patientStep, setPatientStep] = useState('existing');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [selectedPatient, setSelectedPatient] = useState(null);

    const [searchTerm, setSearchTerm] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState([]);

    const [appointment, setAppointment] = useState(initialAppointment);
    const [dentists, setDentists] = useState([]);
    const { options: serviceOptions, loading: servicesLoading } = useBookableServices();
    const [fieldErrors, setFieldErrors] = useState({});

    const query = searchTerm.trim();
    const canSearch = step === 'existing' && query.length >= SEARCH_MIN_LENGTH;
    const visibleResults = canSearch ? searchResults : [];

    useEffect(() => {
        if (!canSearch) return undefined;
        let cancelled = false;
        const timeoutId = setTimeout(async () => {
            setIsSearching(true);
            try {
                const response = await searchPatients({ search: query, limit: 10 });
                if (!cancelled) setSearchResults(response?.data || []);
            } catch (searchError) {
                if (!cancelled) setError(searchError);
            } finally {
                if (!cancelled) setIsSearching(false);
            }
        }, 400);
        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
        };
    }, [query, canSearch]);

    // With a single dentist there is nothing to choose: preselect them
    useEffect(() => {
        let cancelled = false;
        getDentists()
            .then((response) => {
                if (cancelled) return;
                const list = response?.data || [];
                setDentists(list);
                if (list.length === 1) setAppointment((current) => (current.dentistId ? current : { ...current, dentistId: list[0].id }));
            })
            .catch(() => {
                // The dentist stays optional ("any available dentist"); booking still works
            });
        return () => {
            cancelled = true;
        };
    }, []);

    // Likewise for the service when the clinic offers only one besides "Other"
    const realServices = serviceOptions.filter((service) => service.value !== 'Other');
    const onlyService = realServices.length === 1 ? realServices[0].value : '';
    useEffect(() => {
        if (onlyService) setAppointment((current) => (current.serviceType ? current : { ...current, serviceType: onlyService }));
    }, [onlyService]);

    const goTo = (nextStep) => {
        setError(null);
        if (nextStep === 'existing' || nextStep === 'new') setPatientStep(nextStep);
        setStep(nextStep);
    };

    const choosePatient = (patient) => {
        setSelectedPatient(patient);
        goTo('appointment');
    };

    const handleCreatePatient = async (values) => {
        setLoading(true);
        setError(null);
        try {
            const response = await createPatient(values);
            choosePatient(response.data);
        } catch (createError) {
            setError(createError);
        } finally {
            setLoading(false);
        }
    };

    const updateField = (name, value) => {
        setAppointment((current) => ({ ...current, [name]: value }));
        setFieldErrors((current) => ({ ...current, [name]: undefined }));
    };

    const validateAppointment = () => {
        const errors = {};
        if (!appointment.appointmentDate) errors.appointmentDate = t('createRequest.errors.dateRequired');
        else if (isClinicClosedOn(appointment.appointmentDate)) errors.appointmentDate = t('createRequest.errors.clinicClosed');
        if (!TIME_SLOTS.includes(appointment.startTime)) errors.startTime = t('createRequest.errors.timeRequired');
        if (!appointment.serviceType) errors.serviceType = t('createRequest.errors.serviceRequired');
        if (appointment.notes.length > NOTES_MAX_LENGTH) errors.notes = t('createRequest.errors.notesTooLong', { max: NOTES_MAX_LENGTH });
        return errors;
    };

    const isToday = appointment.appointmentDate === todayLocal();

    // A walk-in is booked straight into the calendar with the patient's HN; arriving today
    // means the patient is here, so the visit is checked in at once.
    const handleSubmitAppointment = async (event) => {
        event.preventDefault();
        const errors = validateAppointment();
        setFieldErrors(errors);
        if (Object.values(errors).some(Boolean)) return;

        setLoading(true);
        setError(null);
        try {
            const response = await createAppointment({
                patientHN: selectedPatient.hn,
                appointmentDate: appointment.appointmentDate,
                startTime: appointment.startTime,
                endTime: addMinutesToTime(appointment.startTime, SLOT_MINUTES),
                serviceType: appointment.serviceType,
                dentistId: appointment.dentistId || null,
                status: isToday ? 'confirmed' : 'scheduled',
                notes: appointment.notes.trim(),
            });
            const name = personName(selectedPatient);
            const message = isToday
                ? t('clinicalFlow.walkIn.checkedIn', { name, time: appointment.startTime })
                : t('clinicalFlow.walkIn.booked', { name, date: formatDate(appointment.appointmentDate, i18n.language), time: appointment.startTime });
            onSuccess?.(response?.data || null, message);
            onClose();
        } catch (submitError) {
            setError(submitError);
        } finally {
            setLoading(false);
        }
    };

    const stepIndex = step === 'appointment' ? 1 : 0;
    const stepLabels = [t('createRequest.steps.patient'), t('createRequest.steps.appointment')];

    const backButton = (target) => (
        <button type="button" onClick={() => goTo(target)} className={`${BUTTON_SECONDARY} sm:mr-auto`} disabled={loading}>
            <ArrowLeft size={18} aria-hidden="true" />
            {t('createRequest.back')}
        </button>
    );
    const cancelButton = (
        <button type="button" onClick={onClose} className={BUTTON_SECONDARY} disabled={loading}>
            {t('common.cancel')}
        </button>
    );
    const submitButton = (formId, label) => (
        <button type="submit" form={formId} disabled={loading} className={BUTTON_PRIMARY}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
            {loading ? t('createRequest.saving') : label}
        </button>
    );

    const footers = {
        existing: cancelButton,
        new: <>{backButton('existing')}{cancelButton}{submitButton(PATIENT_FORM_ID, t('createRequest.createAndContinue'))}</>,
        appointment: (
            <>
                {backButton(patientStep)}
                {cancelButton}
                {submitButton(FORM_ID, isToday ? t('clinicalFlow.walkIn.submitToday') : t('clinicalFlow.walkIn.submitLater'))}
            </>
        ),
    };

    const renderExistingStep = () => (
        <div className="space-y-4">
            <div className="relative">
                <label htmlFor={fieldId('search')} className="sr-only">{t('createRequest.searchPlaceholder')}</label>
                <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand" aria-hidden="true" />
                <input
                    id={fieldId('search')}
                    type="search"
                    className={`${INPUT} pl-10`}
                    placeholder={t('createRequest.searchPlaceholder')}
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    autoComplete="off"
                    autoFocus
                />
                {isSearching && <Loader2 className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-brand" aria-hidden="true" />}
            </div>

            <div className="max-h-64 overflow-y-auto rounded-lg border border-brand-light" aria-live="polite">
                {visibleResults.length > 0 ? (
                    <ul>
                        {visibleResults.map((patient) => (
                            <li key={patient.hn} className="border-b border-brand-light last:border-b-0">
                                <button
                                    type="button"
                                    onClick={() => choosePatient(patient)}
                                    className="flex min-h-[44px] w-full items-center justify-between gap-3 p-3 text-left hover:bg-brand-light/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                                >
                                    <span className="flex items-center gap-3">
                                        <User size={18} className="text-brand" aria-hidden="true" />
                                        <span>
                                            <span className="block font-medium text-brand-dark">{personName(patient)}</span>
                                            <span className="block text-xs text-body">{patient.hn} • {patient.phone}</span>
                                        </span>
                                    </span>
                                    <ChevronRight size={16} className="text-brand" aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="p-6 text-center text-sm text-body">
                        {query.length >= SEARCH_MIN_LENGTH && !isSearching ? t('createRequest.noPatients') : t('createRequest.typeToSearch')}
                    </p>
                )}
            </div>

            <button type="button" onClick={() => goTo('new')} className={`${BUTTON_SECONDARY} w-full border-dashed`}>
                <UserPlus size={18} aria-hidden="true" />
                {t('createRequest.createInstead')}
            </button>
        </div>
    );

    const renderNewPatientStep = () => (
        <div>
            <p className="mb-4 text-sm text-body">{t('createRequest.newPatientIntro')}</p>
            <PatientForm
                compact
                formId={PATIENT_FORM_ID}
                defaultValues={/^[\d\s-]+$/.test(query) ? { phone: query } : undefined}
                onSubmit={handleCreatePatient}
                onCancel={() => goTo('existing')}
                isLoading={loading}
            />
        </div>
    );

    const fieldError = (name) => fieldErrors[name] && (
        <p id={fieldId(`${name}-error`)} className={FIELD_ERROR}>{fieldErrors[name]}</p>
    );
    const inputProps = (name, required = false) => ({
        id: fieldId(name),
        className: `${INPUT} ${fieldErrors[name] ? INPUT_INVALID : ''}`,
        value: appointment[name],
        onChange: (event) => updateField(name, event.target.value),
        'aria-invalid': fieldErrors[name] ? 'true' : 'false',
        'aria-describedby': fieldErrors[name] ? fieldId(`${name}-error`) : undefined,
        'aria-required': required ? 'true' : undefined,
    });

    const renderAppointmentStep = () => (
        <form id={FORM_ID} onSubmit={handleSubmitAppointment} className="space-y-4" noValidate>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-light bg-brand-light/40 p-3">
                <span className="flex items-center gap-3">
                    <User size={18} className="text-brand" aria-hidden="true" />
                    <span>
                        <span className="block font-medium text-brand-dark">{personName(selectedPatient)}</span>
                        <span className="block text-xs text-body">HN {selectedPatient?.hn} • {selectedPatient?.phone}</span>
                    </span>
                </span>
                <span className="flex items-center gap-1 text-xs font-medium text-brand">
                    <Check size={16} aria-hidden="true" />
                    {t('createRequest.selected')}
                </span>
            </div>

            <RequiredNote />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <label htmlFor={fieldId('appointmentDate')} className={LABEL}>{t('createRequest.date')}<RequiredMark /></label>
                    <input type="date" {...inputProps('appointmentDate', true)} />
                    {fieldError('appointmentDate')}
                </div>
                <div>
                    <label htmlFor={fieldId('startTime')} className={LABEL}>{t('createRequest.time')}<RequiredMark /></label>
                    <select {...inputProps('startTime', true)}>
                        {TIME_SLOTS.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
                    </select>
                    {fieldError('startTime')}
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <label htmlFor={fieldId('serviceType')} className={LABEL}>{t('createRequest.service')}<RequiredMark /></label>
                    <select {...inputProps('serviceType', true)} disabled={servicesLoading} aria-busy={servicesLoading ? 'true' : undefined}>
                        <option value="">{servicesLoading ? t('booking.form.servicesLoading') : t('booking.form.servicePlaceholder')}</option>
                        {serviceOptions.map((service) => (
                            <option key={service.value} value={service.value}>{service.label}</option>
                        ))}
                    </select>
                    {fieldError('serviceType')}
                </div>
                <div>
                    <label htmlFor={fieldId('dentistId')} className={LABEL}>{t('appointmentForm.dentistLabel')}</label>
                    <select {...inputProps('dentistId')}>
                        <option value="">{t('appointmentForm.anyDentist')}</option>
                        {dentists.map((dentist) => (
                            <option key={dentist.id} value={dentist.id}>{personName(dentist)}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div>
                <label htmlFor={fieldId('notes')} className={LABEL}>{t('createRequest.notes')}</label>
                <textarea rows={3} maxLength={NOTES_MAX_LENGTH} placeholder={t('createRequest.notesPlaceholder')} {...inputProps('notes')} />
                {fieldError('notes')}
            </div>
        </form>
    );

    const steps = {
        existing: renderExistingStep,
        new: renderNewPatientStep,
        appointment: renderAppointmentStep,
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={t('createRequest.title')}
            error={error}
            footer={footers[step]}
            size={step === 'new' ? 'lg' : 'md'}
        >
            <ol className="mb-6 flex items-center justify-center gap-2">
                {stepLabels.map((label, index) => (
                    <li key={label} className="flex items-center gap-2" aria-current={index === stepIndex ? 'step' : undefined}>
                        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium ${index < stepIndex ? 'bg-brand text-white' : index === stepIndex ? 'border-2 border-brand bg-white text-brand-dark' : 'border border-brand-light bg-white text-body'}`}>
                            {index < stepIndex ? <Check size={14} aria-hidden="true" /> : index + 1}
                        </span>
                        <span className={`hidden text-sm sm:inline ${index === stepIndex ? 'font-medium text-brand-dark' : 'text-body'}`}>{label}</span>
                        {index < stepLabels.length - 1 && <span className={`h-0.5 w-8 ${index < stepIndex ? 'bg-brand' : 'bg-brand-light'}`} aria-hidden="true" />}
                    </li>
                ))}
            </ol>
            {steps[step]()}
        </Modal>
    );
};

/**
 * Walk-in (or phone) booking by staff: find or register the patient, then pick the time.
 * Creates a calendar appointment with the patient's HN directly; a visit today is checked in.
 * `onSuccess(appointment, message)` receives the created appointment and a localised notice.
 */
const CreateRequestModal = ({ isOpen, ...props }) => (isOpen ? <CreateRequestDialog {...props} /> : null);

export default CreateRequestModal;
