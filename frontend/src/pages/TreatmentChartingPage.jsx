import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Search, Plus, Stethoscope, Calendar, Banknote, User, ChevronRight, FileText, Clock, Users, Loader2, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import TreatmentFormModal from '../components/TreatmentFormModal';
import StatusBadge from '../components/StatusBadge';
import ErrorNotice from '../components/ui/ErrorNotice';
import LiveNotice from '../components/LiveNotice';
import VisitStepButton from '../components/VisitActions';
import useNotice from '../utils/useNotice';
import { useVisitStatus, visitDoneKey } from '../utils/visitFlow';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, INPUT } from '../components/ui/styles';
import { searchPatients, getTreatments, createTreatment, updateTreatment, getCalendarAppointments, getPatient } from '../services/api';
import useSession from '../utils/useSession';
import { todayLocal } from '../utils/date';
import { ageInYears, formatCurrency, formatDate, personName, toTime24h } from '../components/clinical/format';
import useBookableServices from '../utils/useBookableServices';
import useProcedures from '../utils/useProcedures';
import { useToothNumbering } from '../utils/useClinicSettings';

const QUEUE_STATUSES = ['scheduled', 'confirmed', 'in-progress'];
const BILLING_ROLES = ['staff', 'manager', 'admin'];
const MANAGING_ROLES = ['manager', 'admin'];

const TreatmentChartingPage = () => {
    const { t, i18n } = useTranslation();
    const { labelFor: serviceLabel } = useBookableServices();
    const { labelFor: procedureLabel } = useProcedures();
    // Stored tooth numbers are Universal; shown in the clinic's system, which the text names
    const { formatTeeth } = useToothNumbering();
    const location = useLocation();
    const navigate = useNavigate();
    const user = useSession();
    const userId = user?.id;
    const isDentist = user?.role === 'dentist';
    const canBill = BILLING_ROLES.includes(user?.role);

    const [selectedPatient, setSelectedPatient] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);
    const [hasSearched, setHasSearched] = useState(false);
    const [patientError, setPatientError] = useState(null);

    const [treatments, setTreatments] = useState([]);
    const [isLoadingTreatments, setIsLoadingTreatments] = useState(false);
    const [treatmentsError, setTreatmentsError] = useState(null);

    const [todaysQueue, setTodaysQueue] = useState([]);
    const [isLoadingQueue, setIsLoadingQueue] = useState(true);
    const [queueError, setQueueError] = useState(null);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState('add');
    const [selectedTreatment, setSelectedTreatment] = useState(null);

    const { notice, show: showNotice, clear: clearNotice } = useNotice();
    const { setStatus, pendingId, error: visitError, clearError: clearVisitError } = useVisitStatus();
    const recordHeadingRef = useRef(null);

    const fetchTodaysQueue = useCallback(async () => {
        if (!userId) return;
        setIsLoadingQueue(true);
        setQueueError(null);
        try {
            const today = todayLocal();
            const params = { start: today, end: today };
            if (isDentist) params.dentistId = userId;
            const response = await getCalendarAppointments(params);
            setTodaysQueue((response?.data || [])
                .filter((appointment) => QUEUE_STATUSES.includes(appointment.status))
                .sort((a, b) => a.startTime.localeCompare(b.startTime)));
        } catch (error) {
            setQueueError(error);
        } finally {
            setIsLoadingQueue(false);
        }
    }, [userId, isDentist]);

    useEffect(() => {
        fetchTodaysQueue();
    }, [fetchTodaysQueue]);

    const fetchTreatments = useCallback(async (hn) => {
        setIsLoadingTreatments(true);
        setTreatmentsError(null);
        try {
            const response = await getTreatments({ patientHN: hn });
            setTreatments(Array.isArray(response) ? response : response?.data || []);
        } catch (error) {
            setTreatments([]);
            setTreatmentsError(error);
        } finally {
            setIsLoadingTreatments(false);
        }
    }, []);

    const selectPatient = useCallback((patient) => {
        setSelectedPatient(patient);
        setSearchResults([]);
        setHasSearched(false);
        setSearchTerm('');
        fetchTreatments(patient.hn);
    }, [fetchTreatments]);

    // The full record (medical history, allergies) is loaded for the chart header
    const openPatientByHN = useCallback(async (hn) => {
        setPatientError(null);
        try {
            const response = await getPatient(hn);
            selectPatient(response.data);
            return true;
        } catch (error) {
            setPatientError(error);
            return false;
        }
    }, [selectPatient]);

    // A selected patient's record opens below the queue and search: bring it into view and focus
    // its heading so keyboard and screen-reader users land on it too.
    const selectedHN = selectedPatient?.hn;
    useEffect(() => {
        if (!selectedHN || !recordHeadingRef.current) return;
        recordHeadingRef.current.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
        recordHeadingRef.current.focus({ preventScroll: true });
    }, [selectedHN]);

    const runSearch = useCallback(async (term) => {
        const query = term.trim();
        if (!query) return;
        setIsSearching(true);
        setHasSearched(true);
        setPatientError(null);
        try {
            const response = await searchPatients({ search: query, limit: 10 });
            const results = response?.data || [];
            if (results.length === 1) {
                openPatientByHN(results[0].hn);
            } else {
                setSearchResults(results);
            }
        } catch (error) {
            setSearchResults([]);
            setPatientError(error);
        } finally {
            setIsSearching(false);
        }
    }, [openPatientByHN]);

    const openModal = useCallback((mode, treatment = null) => {
        setModalMode(mode);
        setSelectedTreatment(treatment);
        setIsModalOpen(true);
    }, []);

    // Arrivals from the queue / appointment / patient pages: { patientHN, openAdd? } or { searchTerm }
    useEffect(() => {
        const { patientHN, openAdd, searchTerm: incomingTerm } = location.state || {};
        if (!patientHN && !incomingTerm) return;
        if (patientHN) {
            openPatientByHN(patientHN).then((opened) => {
                if (opened && openAdd) openModal('add');
            });
        } else {
            setSearchTerm(incomingTerm);
            runSearch(incomingTerm);
        }
        navigate(location.pathname, { replace: true, state: null });
    }, [location.state, location.pathname, navigate, openPatientByHN, runSearch, openModal]);

    const handleSearch = (event) => {
        event.preventDefault();
        runSearch(searchTerm);
    };

    const patientLabel = (appointment) => personName(appointment.patient) || appointment.patientHN || t('treatmentCharting.unknownPatient');

    // Check in / start / complete from the queue in one click; starting also opens the chart
    const advanceVisit = async (appointment, status) => {
        clearNotice();
        const updated = await setStatus(appointment, status);
        if (!updated) return;
        showNotice(t(visitDoneKey(status), { name: patientLabel(appointment) }));
        fetchTodaysQueue();
        const hn = appointment.patient?.hn || appointment.patientHN;
        if (status === 'in-progress' && hn && selectedPatient?.hn !== hn) openPatientByHN(hn);
    };

    // Today's open visit of the selected patient: a new treatment is recorded against it
    const linkedAppointment = selectedPatient
        ? todaysQueue.find((appointment) => (appointment.patient?.hn || appointment.patientHN) === selectedPatient.hn)
        : null;

    const handleSubmit = async (payload) => {
        const patient = selectedPatient;
        if (modalMode === 'add') {
            const visit = linkedAppointment;
            await createTreatment({ ...payload, patientHN: patient.hn, ...(visit ? { appointmentId: visit.id } : {}) });
            const message = t('clinicalFlow.treatment.saved', { name: personName(patient) });
            if (visit) {
                showNotice({
                    message,
                    actions: [{
                        label: t('clinicalFlow.treatment.markCompleted'),
                        onClick: () => advanceVisit(visit, 'completed'),
                    }],
                }, null);
            } else {
                showNotice(message);
            }
        } else {
            await updateTreatment(selectedTreatment.id, payload);
            showNotice(t('clinicalFlow.treatment.updated'));
        }
        setIsModalOpen(false);
        fetchTreatments(patient.hn);
    };

    const canEdit = (treatment) =>
        MANAGING_ROLES.includes(user?.role) || (isDentist && treatment.performedBy === userId);

    const totalCost = treatments.reduce((sum, treatment) => sum + (Number(treatment.estimatedCost) || 0), 0);

    const treatmentActions = (treatment) => (
        <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => openModal('view', treatment)} className={BUTTON_SECONDARY}>
                {t('treatmentCharting.actions.view')}
            </button>
            {canEdit(treatment) && (
                <button type="button" onClick={() => openModal('edit', treatment)} className={BUTTON_SECONDARY}>
                    {t('treatmentCharting.actions.edit')}
                </button>
            )}
        </div>
    );

    const procedureChips = (treatment) => (treatment.procedureCodes || []).map((code) => (
        <span key={code} className="mb-1 mr-1 inline-block rounded-lg bg-brand-light px-2 py-0.5 text-xs text-brand-dark">
            {procedureLabel(code)}
        </span>
    ));

    const age = ageInYears(selectedPatient?.dateOfBirth);

    return (
        <DashboardLayout title={t('treatmentCharting.title')}>
            <h1 className="mb-6 flex items-center gap-3 text-2xl font-semibold leading-[1.4] text-brand-dark sm:text-3xl">
                <Stethoscope className="text-brand" aria-hidden="true" />
                {t('treatmentCharting.title')}
            </h1>

            <LiveNotice notice={notice} onDismiss={clearNotice} />
            <ErrorNotice error={visitError} title={t('clinicalFlow.visit.updateFailed')} onDismiss={clearVisitError} />

            <section className={`${CARD} mb-6 p-5`} aria-labelledby="todays-queue-heading">
                <div className="mb-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <span className="rounded-lg bg-brand-light p-2 text-brand" aria-hidden="true">
                            <Users className="h-5 w-5" />
                        </span>
                        <div>
                            <h2 id="todays-queue-heading" className="font-medium text-brand-dark">{t('treatmentCharting.todaysQueue')}</h2>
                            <p className="text-sm text-body">{t('clinicalFlow.treatment.queueHint')}</p>
                        </div>
                    </div>
                    <span className="rounded-full bg-brand-light px-3 py-1 text-sm font-medium text-brand-dark">
                        {t('treatmentCharting.patientCount', { count: todaysQueue.length })}
                    </span>
                </div>

                <ErrorNotice error={queueError} title={t('treatmentCharting.errors.queueFailed')} onRetry={fetchTodaysQueue} />
                {isLoadingQueue ? (
                    <div className="flex justify-center py-6" role="status">
                        <Loader2 className="h-8 w-8 animate-spin text-brand" aria-hidden="true" />
                        <span className="sr-only">{t('treatmentCharting.loading')}</span>
                    </div>
                ) : !queueError && todaysQueue.length === 0 ? (
                    <div className="py-6 text-center text-body">
                        <Calendar className="mx-auto mb-2 h-10 w-10 text-brand" aria-hidden="true" />
                        <p className="text-sm">{t('treatmentCharting.noQueueToday')}</p>
                    </div>
                ) : (
                    <ul className="flex gap-3 overflow-x-auto pb-2">
                        {todaysQueue.map((appointment) => {
                            const hn = appointment.patient?.hn || appointment.patientHN;
                            const isSelected = Boolean(hn) && selectedPatient?.hn === hn;
                            return (
                                <li key={appointment.id} className="shrink-0">
                                    <div className={`flex h-full min-w-[240px] flex-col gap-3 rounded-xl border-2 bg-white p-4 transition-colors ${isSelected ? 'border-brand' : 'border-brand-light'}`}>
                                        <button
                                            type="button"
                                            onClick={() => hn && openPatientByHN(hn)}
                                            aria-pressed={isSelected}
                                            className="block w-full rounded-lg text-left transition-colors hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                                        >
                                            <span className="mb-2 flex items-center gap-3">
                                                <span className="rounded-lg bg-brand-light p-2 text-brand" aria-hidden="true">
                                                    <User className="h-4 w-4" />
                                                </span>
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate font-medium text-brand-dark">
                                                        {personName(appointment.patient) || t('treatmentCharting.unknownPatient')}
                                                    </span>
                                                    <span className="block tabular-nums text-xs text-body">HN: {hn || '-'}</span>
                                                </span>
                                            </span>
                                            <span className="flex items-center justify-between gap-2 text-xs text-body">
                                                <span className="flex items-center gap-1">
                                                    <Clock className="h-3 w-3 text-brand" aria-hidden="true" />
                                                    {toTime24h(appointment.startTime)}
                                                </span>
                                                <StatusBadge status={appointment.status} type="appointment" />
                                            </span>
                                            {appointment.serviceType && (
                                                <span className="mt-2 flex items-center gap-1 text-xs text-body">
                                                    <Stethoscope className="h-3 w-3 text-brand" aria-hidden="true" />
                                                    <span className="truncate">{serviceLabel(appointment.serviceType)}</span>
                                                </span>
                                            )}
                                        </button>
                                        <VisitStepButton
                                            appointment={appointment}
                                            onAdvance={advanceVisit}
                                            pending={pendingId === appointment.id}
                                            disabled={Boolean(pendingId)}
                                            className={`${appointment.status === 'in-progress' ? BUTTON_SECONDARY : BUTTON_PRIMARY} mt-auto w-full`}
                                        />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>

            <section className={`${CARD} mb-6 p-6`}>
                <div className="mx-auto max-w-xl">
                    <form onSubmit={handleSearch} className="flex flex-col gap-2 sm:flex-row" role="search">
                        <label htmlFor="treatment-patient-search" className="sr-only">{t('treatmentCharting.selectPatient')}</label>
                        <div className="relative flex-grow">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-brand" aria-hidden="true" />
                            <input
                                id="treatment-patient-search"
                                type="search"
                                placeholder={t('treatmentCharting.searchPlaceholder')}
                                className={`${INPUT} pl-10`}
                                value={searchTerm}
                                onChange={(event) => setSearchTerm(event.target.value)}
                            />
                        </div>
                        <button type="submit" className={BUTTON_PRIMARY} disabled={isSearching}>
                            {isSearching ? t('treatmentCharting.searching') : t('treatmentCharting.search')}
                        </button>
                    </form>
                    <p className="mt-2 text-center text-sm text-body">{t('treatmentCharting.selectPatient')}</p>

                    <ErrorNotice error={patientError} title={t('treatmentCharting.errors.patientFailed')} onDismiss={() => setPatientError(null)} />

                    {hasSearched && searchResults.length > 0 && (
                        <ul className="mt-4 overflow-hidden rounded-lg border border-brand-light">
                            {searchResults.map((patient) => (
                                <li key={patient.hn} className="border-b border-brand-light last:border-b-0">
                                    <button
                                        type="button"
                                        onClick={() => openPatientByHN(patient.hn)}
                                        className="flex min-h-[44px] w-full items-center justify-between p-4 text-left transition-colors hover:bg-brand-light/40"
                                    >
                                        <span>
                                            <span className="block font-medium text-brand-dark">{personName(patient)}</span>
                                            <span className="block text-sm text-body">{patient.hn} • {patient.phone}</span>
                                        </span>
                                        <ChevronRight className="text-brand" aria-hidden="true" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {hasSearched && !isSearching && !patientError && searchResults.length === 0 && !selectedPatient && (
                        <p className="mt-4 text-center text-body">{t('treatmentCharting.noPatientsFound')}</p>
                    )}
                </div>
            </section>

            {selectedPatient ? (
                <div className="scroll-mt-6 space-y-6">
                    {selectedPatient.allergies && (
                        <div role="note" className="flex items-start gap-3 rounded-xl border-2 border-status-danger bg-white p-4 text-status-danger">
                            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
                            <div>
                                <p className="font-semibold">{t('clinicalFlow.treatment.allergyAlert')}</p>
                                <p className="text-body">{selectedPatient.allergies}</p>
                            </div>
                        </div>
                    )}
                    <div className={`grid grid-cols-1 gap-6 ${canBill ? 'lg:grid-cols-3' : ''}`}>
                        <div className={`${CARD} flex flex-col items-start justify-between gap-4 p-6 sm:flex-row ${canBill ? 'lg:col-span-2' : ''}`}>
                            <div className="flex gap-4">
                                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand-light" aria-hidden="true">
                                    <User className="h-8 w-8 text-brand" />
                                </span>
                                <div>
                                    <h2
                                        ref={recordHeadingRef}
                                        tabIndex={-1}
                                        className="scroll-mt-6 text-xl font-medium text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                    >
                                        {personName(selectedPatient)}
                                    </h2>
                                    {linkedAppointment && (
                                        <p className="mt-1 flex items-center gap-2 text-sm text-body">
                                            <Calendar className="h-4 w-4 text-brand" aria-hidden="true" />
                                            {t('clinicalFlow.treatment.linkedVisit', { time: toTime24h(linkedAppointment.startTime) })}
                                            <StatusBadge status={linkedAppointment.status} type="appointment" />
                                        </p>
                                    )}
                                    <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-sm text-body">
                                        <div><dt className="sr-only">HN</dt><dd className="rounded-lg bg-brand-light px-2 font-medium text-brand-dark">{selectedPatient.hn}</dd></div>
                                        <div className="flex gap-1"><dt>{t('treatmentCharting.age')}:</dt><dd>{age ?? '-'}</dd></div>
                                        <div className="flex gap-1"><dt>{t('treatmentCharting.gender')}:</dt><dd>{selectedPatient.gender ? t(`patientForm.options.${selectedPatient.gender}`) : '-'}</dd></div>
                                        <div className="flex gap-1"><dt>{t('treatmentCharting.phone')}:</dt><dd>{selectedPatient.phone || '-'}</dd></div>
                                    </dl>
                                    <dl className="mt-3 max-w-lg space-y-1 text-sm text-body">
                                        <div>
                                            <dt className="inline font-medium">{t('treatmentCharting.medicalHistory')}: </dt>
                                            <dd className="inline">{selectedPatient.medicalHistory || t('treatmentCharting.none')}</dd>
                                        </div>
                                        {!selectedPatient.allergies && (
                                            <div>
                                                <dt className="inline font-medium">{t('treatmentCharting.allergies')}: </dt>
                                                <dd className="inline">{t('treatmentCharting.none')}</dd>
                                            </div>
                                        )}
                                    </dl>
                                </div>
                            </div>
                            <button type="button" onClick={() => openModal('add')} className={BUTTON_PRIMARY}>
                                <Plus size={20} aria-hidden="true" />
                                {t('treatmentCharting.addTreatment')}
                            </button>
                        </div>

                        {canBill && (
                            <div className="flex flex-col justify-center rounded-xl bg-brand-dark p-6 text-white shadow-soft">
                                <h3 className="mb-1 font-medium">{t('treatmentCharting.totalValue')}</h3>
                                <p className="text-3xl font-semibold tracking-tight">{formatCurrency(totalCost, i18n.language)}</p>
                                <p className="mt-2 text-sm">{t('treatmentCharting.totalValueDesc')}</p>
                                <button
                                    type="button"
                                    onClick={() => navigate('/dashboard/billing', { state: { patient: selectedPatient, autoOpen: true } })}
                                    className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-white px-4 font-semibold text-brand-dark transition-colors hover:bg-brand-light"
                                >
                                    <Banknote size={18} aria-hidden="true" />
                                    {t('treatmentCharting.createInvoice')}
                                </button>
                            </div>
                        )}
                    </div>

                    <section className={`${CARD} overflow-hidden`} aria-labelledby="treatment-history-heading">
                        <div className="border-b border-brand-light p-6">
                            <h3 id="treatment-history-heading" className="text-lg font-medium text-brand-dark">{t('treatmentCharting.history')}</h3>
                        </div>
                        <div className="px-6 pt-4">
                            <ErrorNotice error={treatmentsError} title={t('treatmentCharting.errors.historyFailed')} onRetry={() => fetchTreatments(selectedPatient.hn)} />
                        </div>

                        {isLoadingTreatments ? (
                            <p className="p-12 text-center text-body" role="status">{t('treatmentCharting.loading')}</p>
                        ) : treatmentsError ? null : treatments.length === 0 ? (
                            <div className="p-12 text-center text-body">
                                <FileText className="mx-auto mb-3 h-12 w-12 text-brand" aria-hidden="true" />
                                <p>{t('treatmentCharting.noHistory')}</p>
                            </div>
                        ) : (
                            <>
                                <div className="hidden overflow-x-auto lg:block">
                                    <table className="w-full border-collapse text-left">
                                        <thead className="bg-brand-light text-sm text-brand-dark">
                                            <tr>
                                                <th scope="col" className="px-6 py-4 font-medium">{t('treatmentCharting.table.date')}</th>
                                                <th scope="col" className="px-6 py-4 font-medium">{t('treatmentCharting.table.procedures')}</th>
                                                <th scope="col" className="px-6 py-4 font-medium">{t('treatmentCharting.table.teeth')}</th>
                                                <th scope="col" className="px-6 py-4 font-medium">{t('treatmentCharting.table.dentist')}</th>
                                                <th scope="col" className="px-6 py-4 font-medium">{t('treatmentCharting.table.status')}</th>
                                                {canBill && <th scope="col" className="px-6 py-4 text-right font-medium">{t('treatmentCharting.table.cost')}</th>}
                                                <th scope="col" className="px-6 py-4 text-right font-medium">{t('treatmentCharting.table.actions')}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-brand-light">
                                            {treatments.map((treatment) => (
                                                <tr key={treatment.id} className="transition-colors hover:bg-brand-light/20">
                                                    <td className="whitespace-nowrap px-6 py-4 text-sm text-body">{formatDate(treatment.treatmentDate, i18n.language)}</td>
                                                    <td className="max-w-xs px-6 py-4 text-sm text-body">{procedureChips(treatment)}</td>
                                                    <td className="px-6 py-4 text-sm text-body">{formatTeeth(treatment.toothNumbers) || '-'}</td>
                                                    <td className="px-6 py-4 text-sm text-body">{personName(treatment.dentist) || '-'}</td>
                                                    <td className="px-6 py-4"><StatusBadge status={treatment.status} type="treatment" /></td>
                                                    {canBill && <td className="px-6 py-4 text-right text-sm font-medium text-body">{formatCurrency(treatment.estimatedCost, i18n.language)}</td>}
                                                    <td className="px-6 py-4">{treatmentActions(treatment)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <ul className="space-y-3 p-4 lg:hidden">
                                    {treatments.map((treatment) => (
                                        <li key={treatment.id} className="rounded-xl border border-brand-light p-4">
                                            <div className="mb-2 flex items-center justify-between gap-2">
                                                <span className="text-sm font-medium text-brand-dark">{formatDate(treatment.treatmentDate, i18n.language)}</span>
                                                <StatusBadge status={treatment.status} type="treatment" />
                                            </div>
                                            <div className="mb-2">{procedureChips(treatment)}</div>
                                            <dl className="mb-3 grid grid-cols-2 gap-2 text-sm text-body">
                                                <dt>{t('treatmentCharting.table.teeth')}</dt>
                                                <dd>{formatTeeth(treatment.toothNumbers) || '-'}</dd>
                                                <dt>{t('treatmentCharting.table.dentist')}</dt>
                                                <dd>{personName(treatment.dentist) || '-'}</dd>
                                                {canBill && (
                                                    <>
                                                        <dt>{t('treatmentCharting.table.cost')}</dt>
                                                        <dd>{formatCurrency(treatment.estimatedCost, i18n.language)}</dd>
                                                    </>
                                                )}
                                            </dl>
                                            {treatmentActions(treatment)}
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </section>
                </div>
            ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-brand-light bg-white py-20">
                    <User className="mb-4 h-16 w-16 text-brand" aria-hidden="true" />
                    <h3 className="text-lg font-medium text-brand-dark">{t('treatmentCharting.noPatientSelected')}</h3>
                    <p className="mt-2 max-w-sm text-center text-body">{t('treatmentCharting.noPatientDesc')}</p>
                </div>
            )}

            <TreatmentFormModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                onSubmit={handleSubmit}
                initialData={selectedTreatment}
                patient={selectedPatient}
                isViewMode={modalMode === 'view'}
                requireDentist={!isDentist}
                defaultDentistId={modalMode === 'add' && !isDentist ? linkedAppointment?.dentistId || '' : ''}
            />
        </DashboardLayout>
    );
};

export default TreatmentChartingPage;
