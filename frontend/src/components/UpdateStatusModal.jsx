import React, { useEffect, useId, useState } from 'react';
import { ArrowLeft, Calendar, Check, ChevronRight, Loader2, Search, User, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import PatientForm from './PatientForm';
import { RequiredMark, RequiredNote } from './forms/RequiredMark';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { updateAppointmentStatus, getDentists, searchPatients, createPatient } from '../services/api';
import { addMinutesToTime, formatDate, personName, toDateOnly, toTime24h } from './clinical/format';
import { CLINIC_OPEN, DEFAULT_APPOINTMENT_MINUTES } from './clinical/appointments';
import { REQUEST_STATUSES, getStatusDefinition } from './clinical/status';

const STATUS_FORM_ID = 'request-status-form';
const SCHEDULE_FORM_ID = 'request-schedule-form';
const PATIENT_FORM_ID = 'request-patient-form';
const SEARCH_MIN_LENGTH = 2;

const splitName = (name = '') => {
    const [firstName = '', ...rest] = name.trim().split(/\s+/);
    return { firstName, lastName: rest.join(' ') };
};

const initialSchedule = (request) => {
    const startTime = toTime24h(request?.preferredTime) || CLINIC_OPEN;
    return {
        appointmentDate: toDateOnly(request?.preferredDate),
        startTime,
        endTime: addMinutesToTime(startTime, DEFAULT_APPOINTMENT_MINUTES),
        dentistId: '',
    };
};

const StepIndicator = ({ steps, current }) => (
    <ol className="mb-5 flex items-center gap-2">
        {steps.map((label, index) => {
            const done = index < current;
            const active = index === current;
            return (
                <li key={label} className="flex flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-medium ${done ? 'bg-brand text-white' : active ? 'border-2 border-brand bg-white text-brand-dark' : 'border border-brand-light bg-white text-body'}`}>
                        {done ? <Check size={14} aria-hidden="true" /> : index + 1}
                    </span>
                    <span className={`text-sm ${active ? 'font-medium text-brand-dark' : 'text-body'}`}>{label}</span>
                    {index < steps.length - 1 && <span className={`h-0.5 flex-1 ${done ? 'bg-brand' : 'bg-brand-light'}`} aria-hidden="true" />}
                </li>
            );
        })}
    </ol>
);

// Mounted only while open, so each open starts from the given request
const UpdateStatusDialog = ({ onClose, request, onStatusUpdate }) => {
    const { t, i18n } = useTranslation();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;

    // step: 'status' | 'patient-search' | 'patient-create' | 'schedule'
    const [step, setStep] = useState('status');
    const [selectedStatus, setSelectedStatus] = useState(request.status);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);

    const [dentists, setDentists] = useState([]);
    const [schedule, setSchedule] = useState(() => initialSchedule(request));
    const [scheduleError, setScheduleError] = useState(null);

    const [searchTerm, setSearchTerm] = useState(request.phone || '');
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState([]);
    const [selectedPatient, setSelectedPatient] = useState(null);

    useEffect(() => {
        let cancelled = false;
        getDentists()
            .then((response) => {
                if (cancelled) return;
                const list = response?.data || [];
                setDentists(list);
                // With a single dentist there is nothing to choose: preselect them
                if (list.length === 1) setSchedule((current) => (current.dentistId ? current : { ...current, dentistId: list[0].id }));
            })
            .catch((loadError) => {
                if (!cancelled) setError(loadError);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const query = searchTerm.trim();
    const canSearch = step === 'patient-search' && query.length >= SEARCH_MIN_LENGTH;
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

    const isConfirming = selectedStatus === 'confirmed' && request.status !== 'confirmed';
    const goTo = (nextStep) => {
        setError(null);
        setStep(nextStep);
    };

    const finish = async (action) => {
        setIsLoading(true);
        setError(null);
        try {
            await action();
            onStatusUpdate();
            onClose();
        } catch (submitError) {
            setError(submitError);
        } finally {
            setIsLoading(false);
        }
    };

    const handleStatusSubmit = (event) => {
        event.preventDefault();
        if (isConfirming) {
            goTo('patient-search');
            return;
        }
        finish(() => updateAppointmentStatus(request.requestId, selectedStatus));
    };

    const handleCreatePatient = async (values) => {
        setIsLoading(true);
        setError(null);
        try {
            const response = await createPatient(values);
            setSelectedPatient(response.data);
            setStep('schedule');
        } catch (createError) {
            setError(createError);
        } finally {
            setIsLoading(false);
        }
    };

    const updateStartTime = (startTime) => {
        setSchedule((current) => ({
            ...current,
            startTime,
            endTime: startTime ? addMinutesToTime(startTime, DEFAULT_APPOINTMENT_MINUTES) : current.endTime,
        }));
    };

    const validateSchedule = () => {
        if (!schedule.appointmentDate) return { field: 'appointmentDate', message: t('appointmentForm.errors.dateRequired') };
        if (!schedule.startTime) return { field: 'startTime', message: t('appointmentForm.errors.startTimeRequired') };
        if (!schedule.endTime) return { field: 'endTime', message: t('appointmentForm.errors.endTimeRequired') };
        if (schedule.endTime <= schedule.startTime) return { field: 'endTime', message: t('appointmentForm.errors.endTimeAfterStart') };
        return null;
    };

    const handleScheduleSubmit = (event) => {
        event.preventDefault();
        const invalid = validateSchedule();
        setScheduleError(invalid);
        if (invalid) return;
        finish(() => updateAppointmentStatus(
            request.requestId,
            'confirmed',
            null,
            {
                appointmentDate: schedule.appointmentDate,
                startTime: schedule.startTime,
                endTime: schedule.endTime,
                dentistId: schedule.dentistId || null,
            },
            selectedPatient.hn
        ));
    };

    const confirmSteps = [t('updateStatus.steps.patient'), t('updateStatus.steps.schedule')];
    const scheduleFieldError = (field) => scheduleError?.field === field && (
        <p id={fieldId(`${field}-error`)} className={FIELD_ERROR}>{scheduleError.message}</p>
    );
    const scheduleInputClass = (field) => `${INPUT} ${scheduleError?.field === field ? INPUT_INVALID : ''}`;

    const renderStatusStep = () => (
        <form id={STATUS_FORM_ID} onSubmit={handleStatusSubmit}>
            <fieldset>
                <legend className={LABEL}>{t('staffDashboard.updateStatus.selectStatus')}</legend>
                <div className="space-y-2">
                    {REQUEST_STATUSES.map((status) => {
                        const checked = selectedStatus === status;
                        return (
                            <label
                                key={status}
                                className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border p-3 transition-colors ${checked ? 'border-brand bg-brand-light/40' : 'border-brand-light hover:bg-brand-light/20'}`}
                            >
                                <input
                                    type="radio"
                                    name="request-status"
                                    value={status}
                                    checked={checked}
                                    onChange={() => setSelectedStatus(status)}
                                    className="h-4 w-4 accent-brand"
                                />
                                <span className="font-medium text-brand-dark">{t(getStatusDefinition('request', status).labelKey)}</span>
                            </label>
                        );
                    })}
                </div>
            </fieldset>
            {isConfirming && <p className="mt-4 text-sm text-body">{t('staffDashboard.updateStatus.scheduleNote')}</p>}
        </form>
    );

    const renderPatientSearchStep = () => (
        <div className="space-y-4">
            <StepIndicator steps={confirmSteps} current={0} />
            <p className="text-sm text-body">{t('updateStatus.searchIntro')}</p>
            <div className="relative">
                <label htmlFor={fieldId('search')} className="sr-only">{t('updateStatus.searchPlaceholder')}</label>
                <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand" aria-hidden="true" />
                <input
                    id={fieldId('search')}
                    type="search"
                    className={`${INPUT} pl-10`}
                    placeholder={t('updateStatus.searchPlaceholder')}
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    autoComplete="off"
                />
                {isSearching && <Loader2 className="absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-brand" aria-hidden="true" />}
            </div>

            <div className="max-h-56 overflow-y-auto rounded-lg border border-brand-light" aria-live="polite">
                {visibleResults.length > 0 ? (
                    <ul>
                        {visibleResults.map((patient) => (
                            <li key={patient.hn} className="border-b border-brand-light last:border-b-0">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedPatient(patient);
                                        goTo('schedule');
                                    }}
                                    className="flex min-h-[44px] w-full items-center justify-between gap-3 p-3 text-left hover:bg-brand-light/40"
                                >
                                    <span className="flex items-center gap-3">
                                        <User size={16} className="text-brand" aria-hidden="true" />
                                        <span>
                                            <span className="block text-sm font-medium text-brand-dark">{personName(patient)}</span>
                                            <span className="block text-xs text-body">HN: {patient.hn} • {patient.phone}</span>
                                        </span>
                                    </span>
                                    <ChevronRight size={16} className="text-brand" aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="p-4 text-center text-sm text-body">
                        {searchTerm.trim().length >= SEARCH_MIN_LENGTH && !isSearching ? t('updateStatus.noPatients') : t('updateStatus.typeToSearch')}
                    </p>
                )}
            </div>

            <button type="button" onClick={() => goTo('patient-create')} className={`${BUTTON_SECONDARY} w-full border-dashed`}>
                <UserPlus size={18} aria-hidden="true" />
                {t('updateStatus.createPatient')}
            </button>
        </div>
    );

    const renderPatientCreateStep = () => {
        const { firstName, lastName } = splitName(request.name);
        return (
            <div>
                <StepIndicator steps={confirmSteps} current={0} />
                <p className="mb-4 text-sm text-body">{t('updateStatus.createIntro')}</p>
                <PatientForm
                    compact
                    formId={PATIENT_FORM_ID}
                    defaultValues={{ firstName, lastName, phone: request.phone || '', email: request.email || '' }}
                    onSubmit={handleCreatePatient}
                    onCancel={() => goTo('patient-search')}
                    isLoading={isLoading}
                />
            </div>
        );
    };

    const renderScheduleStep = () => (
        <form id={SCHEDULE_FORM_ID} onSubmit={handleScheduleSubmit} className="space-y-4" noValidate>
            <StepIndicator steps={confirmSteps} current={1} />
            <div className="flex items-center justify-between gap-3 rounded-lg border border-brand-light bg-brand-light/40 p-3">
                <span className="flex items-center gap-3">
                    <User size={16} className="text-brand" aria-hidden="true" />
                    <span>
                        <span className="block text-sm font-medium text-brand-dark">{personName(selectedPatient)}</span>
                        <span className="block text-xs text-body">HN: {selectedPatient?.hn} • {selectedPatient?.phone}</span>
                    </span>
                </span>
                <span className="flex items-center gap-1 text-xs font-medium text-brand">
                    <Check size={14} aria-hidden="true" />
                    {t('updateStatus.patientSelected')}
                </span>
            </div>

            <RequiredNote />

            <div>
                <label htmlFor={fieldId('dentist')} className={LABEL}>{t('staffDashboard.updateStatus.assignDentist')}</label>
                <select
                    id={fieldId('dentist')}
                    className={INPUT}
                    value={schedule.dentistId}
                    onChange={(event) => setSchedule((current) => ({ ...current, dentistId: event.target.value }))}
                >
                    <option value="">{t('appointmentForm.anyDentist')}</option>
                    {dentists.map((dentist) => (
                        <option key={dentist.id} value={dentist.id}>{personName(dentist)}</option>
                    ))}
                </select>
            </div>

            <div>
                <label htmlFor={fieldId('appointmentDate')} className={LABEL}>{t('staffDashboard.updateStatus.appointmentDate')}<RequiredMark /></label>
                <div className="relative">
                    <Calendar size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand" aria-hidden="true" />
                    <input
                        id={fieldId('appointmentDate')}
                        type="date"
                        aria-required="true"
                        className={`${scheduleInputClass('appointmentDate')} pl-10`}
                        value={schedule.appointmentDate}
                        onChange={(event) => setSchedule((current) => ({ ...current, appointmentDate: event.target.value }))}
                        aria-describedby={scheduleError?.field === 'appointmentDate' ? fieldId('appointmentDate-error') : fieldId('preferred')}
                    />
                </div>
                <p id={fieldId('preferred')} className="mt-1 text-sm text-body">
                    {t('updateStatus.preferred', {
                        date: formatDate(request.preferredDate, i18n.language, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
                        time: toTime24h(request.preferredTime) || request.preferredTime || '-',
                    })}
                </p>
                {scheduleFieldError('appointmentDate')}
            </div>

            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label htmlFor={fieldId('startTime')} className={LABEL}>{t('staffDashboard.updateStatus.startTime')}<RequiredMark /></label>
                    <input
                        id={fieldId('startTime')}
                        type="time"
                        aria-required="true"
                        className={scheduleInputClass('startTime')}
                        value={schedule.startTime}
                        onChange={(event) => updateStartTime(event.target.value)}
                        aria-describedby={scheduleError?.field === 'startTime' ? fieldId('startTime-error') : undefined}
                    />
                    {scheduleFieldError('startTime')}
                </div>
                <div>
                    <label htmlFor={fieldId('endTime')} className={LABEL}>{t('staffDashboard.updateStatus.endTime')}<RequiredMark /></label>
                    <input
                        id={fieldId('endTime')}
                        type="time"
                        aria-required="true"
                        className={scheduleInputClass('endTime')}
                        value={schedule.endTime}
                        onChange={(event) => setSchedule((current) => ({ ...current, endTime: event.target.value }))}
                        aria-describedby={scheduleError?.field === 'endTime' ? fieldId('endTime-error') : undefined}
                    />
                    {scheduleFieldError('endTime')}
                </div>
            </div>
        </form>
    );

    const backButton = (target) => (
        <button type="button" onClick={() => goTo(target)} className={`${BUTTON_SECONDARY} sm:mr-auto`} disabled={isLoading}>
            <ArrowLeft size={18} aria-hidden="true" />
            {t('updateStatus.back')}
        </button>
    );

    const cancelButton = (
        <button type="button" onClick={onClose} className={BUTTON_SECONDARY} disabled={isLoading}>
            {t('staffDashboard.updateStatus.cancel')}
        </button>
    );

    const submitButton = (formId, label) => (
        <button type="submit" form={formId} className={BUTTON_PRIMARY} disabled={isLoading}>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {isLoading ? t('staffDashboard.updateStatus.updating') : label}
        </button>
    );

    const footers = {
        status: <>{cancelButton}{submitButton(STATUS_FORM_ID, isConfirming ? t('updateStatus.next') : t('staffDashboard.updateStatus.confirm'))}</>,
        'patient-search': <>{backButton('status')}{cancelButton}</>,
        'patient-create': <>{backButton('patient-search')}{cancelButton}{submitButton(PATIENT_FORM_ID, t('updateStatus.createAndContinue'))}</>,
        schedule: <>{backButton('patient-search')}{cancelButton}{submitButton(SCHEDULE_FORM_ID, t('staffDashboard.updateStatus.confirmAndSchedule'))}</>,
    };

    const steps = {
        status: renderStatusStep,
        'patient-search': renderPatientSearchStep,
        'patient-create': renderPatientCreateStep,
        schedule: renderScheduleStep,
    };

    return (
        <Modal
            open
            onClose={onClose}
            title={`${t('staffDashboard.updateStatus.title')} · ${request.requestId}`}
            error={error}
            footer={footers[step]}
            size={step === 'patient-create' ? 'lg' : 'md'}
        >
            <p className="mb-4 text-sm text-body">{request.name}</p>
            {steps[step]()}
        </Modal>
    );
};

/**
 * Changes the status of an appointment request. Confirming a request that is not yet confirmed
 * walks through: find or register the patient -> choose dentist, date and time.
 */
const UpdateStatusModal = ({ isOpen, request, ...props }) => (
    isOpen && request ? <UpdateStatusDialog request={request} {...props} /> : null
);

export default UpdateStatusModal;
