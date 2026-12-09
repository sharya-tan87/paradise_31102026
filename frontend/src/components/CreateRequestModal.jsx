import React, { useEffect, useId, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Loader2, Save, Search, User, UserPlus, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import PatientForm from './PatientForm';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { createStaffAppointmentRequest, searchPatients, createPatient } from '../services/api';
import { clinicNow, todayLocal } from '../utils/date';
import { personName } from './clinical/format';
import useBookableServices from '../utils/useBookableServices';
import businessConfig, { getBookableTimeSlots, isClinicClosedOn } from '../config/business';

const FORM_ID = 'walk-in-request-form';
const SEARCH_MIN_LENGTH = 2;
const NOTES_MAX_LENGTH = businessConfig.booking.notesMaxLength;
const TIME_SLOTS = getBookableTimeSlots();

// First slot that has not started yet today, else the first slot of the day
const defaultSlot = () => {
    const now = clinicNow();
    const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return TIME_SLOTS.find((slot) => slot >= current) || TIME_SLOTS[0];
};

const initialAppointment = () => ({
    preferredDate: todayLocal(),
    preferredTime: defaultSlot(),
    serviceType: '',
    notes: '',
});

// Mounted only while open, so each open starts at the first step with empty fields
const CreateRequestDialog = ({ onClose, onSuccess }) => {
    const { t } = useTranslation();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;

    // step: 'select' | 'existing' | 'new' | 'appointment'
    const [step, setStep] = useState('select');
    const [patientStep, setPatientStep] = useState('existing');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [selectedPatient, setSelectedPatient] = useState(null);

    const [searchTerm, setSearchTerm] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState([]);

    const [appointment, setAppointment] = useState(initialAppointment);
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

    const updateAppointment = (name, value) => {
        setAppointment((current) => ({ ...current, [name]: value }));
        setFieldErrors((current) => ({ ...current, [name]: undefined }));
    };

    const validateAppointment = () => {
        const errors = {};
        if (!appointment.preferredDate) errors.preferredDate = t('createRequest.errors.dateRequired');
        else if (isClinicClosedOn(appointment.preferredDate)) errors.preferredDate = t('createRequest.errors.clinicClosed');
        if (!TIME_SLOTS.includes(appointment.preferredTime)) errors.preferredTime = t('createRequest.errors.timeRequired');
        if (!appointment.serviceType) errors.serviceType = t('createRequest.errors.serviceRequired');
        if (appointment.notes.length > NOTES_MAX_LENGTH) errors.notes = t('createRequest.errors.notesTooLong', { max: NOTES_MAX_LENGTH });
        return errors;
    };

    const handleSubmitAppointment = async (event) => {
        event.preventDefault();
        const errors = validateAppointment();
        setFieldErrors(errors);
        if (Object.values(errors).some(Boolean)) return;

        setLoading(true);
        setError(null);
        try {
            const payload = {
                name: personName(selectedPatient),
                phone: selectedPatient.phone,
                preferredDate: appointment.preferredDate,
                preferredTime: appointment.preferredTime,
                serviceType: appointment.serviceType,
                notes: appointment.notes.trim(),
            };
            if (selectedPatient.email) payload.email = selectedPatient.email;
            await createStaffAppointmentRequest(payload);
            onSuccess?.();
            onClose();
        } catch (submitError) {
            setError(submitError);
        } finally {
            setLoading(false);
        }
    };

    const stepIndex = step === 'select' ? 0 : step === 'appointment' ? 2 : 1;
    const stepLabels = [t('createRequest.steps.type'), t('createRequest.steps.patient'), t('createRequest.steps.appointment')];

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

    const footers = {
        select: cancelButton,
        existing: <>{backButton('select')}{cancelButton}</>,
        new: null,
        appointment: (
            <>
                {backButton(patientStep)}
                {cancelButton}
                <button type="submit" form={FORM_ID} disabled={loading} className={BUTTON_PRIMARY}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                    {loading ? t('createRequest.saving') : t('createRequest.submit')}
                </button>
            </>
        ),
    };

    const choiceButton = (target, icon, title, description) => (
        <button
            type="button"
            onClick={() => goTo(target)}
            className="flex w-full items-center gap-4 rounded-xl border-2 border-brand-light p-4 text-left transition-colors hover:border-brand hover:bg-brand-light/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
            <span className="rounded-full bg-brand-light p-3 text-brand" aria-hidden="true">{icon}</span>
            <span>
                <span className="block font-medium text-brand-dark">{title}</span>
                <span className="block text-sm text-body">{description}</span>
            </span>
        </button>
    );

    const renderSelectStep = () => (
        <div className="space-y-4">
            <p className="text-center text-body">{t('createRequest.selectIntro')}</p>
            {choiceButton('existing', <Users size={24} />, t('createRequest.existingPatient'), t('createRequest.existingPatientDesc'))}
            {choiceButton('new', <UserPlus size={24} />, t('createRequest.newPatient'), t('createRequest.newPatientDesc'))}
        </div>
    );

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
                                    className="flex min-h-[44px] w-full items-center justify-between gap-3 p-3 text-left hover:bg-brand-light/40"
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
                ) : searchTerm.trim().length >= SEARCH_MIN_LENGTH && !isSearching ? (
                    <div className="p-6 text-center text-body">
                        <p className="mb-2">{t('createRequest.noPatients')}</p>
                        <button type="button" onClick={() => goTo('new')} className="font-medium text-brand hover:text-brand-dark">
                            {t('createRequest.createInstead')}
                        </button>
                    </div>
                ) : (
                    <p className="p-6 text-center text-sm text-body">{t('createRequest.typeToSearch')}</p>
                )}
            </div>
        </div>
    );

    const renderNewPatientStep = () => (
        <div>
            <p className="mb-4 text-sm text-body">{t('createRequest.newPatientIntro')}</p>
            <PatientForm
                compact
                onSubmit={handleCreatePatient}
                onCancel={() => goTo('select')}
                isLoading={loading}
                submitLabel={t('createRequest.createAndContinue')}
                cancelLabel={t('createRequest.back')}
            />
        </div>
    );

    const fieldError = (name) => fieldErrors[name] && (
        <p id={fieldId(`${name}-error`)} className={FIELD_ERROR}>{fieldErrors[name]}</p>
    );
    const inputProps = (name) => ({
        id: fieldId(name),
        className: `${INPUT} ${fieldErrors[name] ? INPUT_INVALID : ''}`,
        value: appointment[name],
        onChange: (event) => updateAppointment(name, event.target.value),
        'aria-invalid': fieldErrors[name] ? 'true' : 'false',
        'aria-describedby': fieldErrors[name] ? fieldId(`${name}-error`) : undefined,
    });

    const renderAppointmentStep = () => (
        <form id={FORM_ID} onSubmit={handleSubmitAppointment} className="space-y-4" noValidate>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-light bg-brand-light/40 p-3">
                <span className="flex items-center gap-3">
                    <User size={18} className="text-brand" aria-hidden="true" />
                    <span>
                        <span className="block font-medium text-brand-dark">{personName(selectedPatient)}</span>
                        <span className="block text-xs text-body">{selectedPatient?.hn} • {selectedPatient?.phone}</span>
                    </span>
                </span>
                <span className="flex items-center gap-1 text-xs font-medium text-brand">
                    <Check size={16} aria-hidden="true" />
                    {t('createRequest.selected')}
                </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <label htmlFor={fieldId('preferredDate')} className={LABEL}>{t('createRequest.date')}<span aria-hidden="true"> *</span></label>
                    <input type="date" {...inputProps('preferredDate')} />
                    {fieldError('preferredDate')}
                </div>
                <div>
                    <label htmlFor={fieldId('preferredTime')} className={LABEL}>{t('createRequest.time')}<span aria-hidden="true"> *</span></label>
                    <select {...inputProps('preferredTime')}>
                        {TIME_SLOTS.map((slot) => <option key={slot} value={slot}>{slot}</option>)}
                    </select>
                    {fieldError('preferredTime')}
                </div>
            </div>

            <div>
                <label htmlFor={fieldId('serviceType')} className={LABEL}>{t('createRequest.service')}<span aria-hidden="true"> *</span></label>
                <select {...inputProps('serviceType')} disabled={servicesLoading} aria-busy={servicesLoading ? 'true' : undefined}>
                    <option value="">{servicesLoading ? t('booking.form.servicesLoading') : t('booking.form.servicePlaceholder')}</option>
                    {serviceOptions.map((service) => (
                        <option key={service.value} value={service.value}>{service.label}</option>
                    ))}
                </select>
                {fieldError('serviceType')}
            </div>

            <div>
                <label htmlFor={fieldId('notes')} className={LABEL}>{t('createRequest.notes')}</label>
                <textarea rows={3} maxLength={NOTES_MAX_LENGTH} placeholder={t('createRequest.notesPlaceholder')} {...inputProps('notes')} />
                {fieldError('notes')}
            </div>
        </form>
    );

    const steps = {
        select: renderSelectStep,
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

/** Staff-entered walk-in / phone request: choose or register the patient, then the visit details. */
const CreateRequestModal = ({ isOpen, ...props }) => (isOpen ? <CreateRequestDialog {...props} /> : null);

export default CreateRequestModal;
