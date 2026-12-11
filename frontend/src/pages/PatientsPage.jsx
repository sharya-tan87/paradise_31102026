import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, Search, Edit, Trash2, Eye, User, Phone, ChevronLeft, ChevronRight, Loader2, CalendarX, CalendarPlus, Stethoscope } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import PatientForm from '../components/PatientForm';
import ViewPatientModal from '../components/ViewPatientModal';
import PatientEditForm from '../components/portal/PatientEditForm';
import Modal from '../components/ui/Modal';
import ErrorNotice from '../components/ui/ErrorNotice';
import LiveNotice from '../components/LiveNotice';
import useNotice from '../utils/useNotice';
import { BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, ICON_BUTTON, INPUT } from '../components/ui/styles';
import { searchPatients, createPatient, updatePatient, deletePatient, getPatientDeactivationImpact } from '../services/api';
import { ageInYears, formatDate, patientTitle, personName } from '../components/clinical/format';

const PAGE_SIZE = 20;
const CREATE_FORM_ID = 'patient-create-form';
const EDIT_FORM_ID = 'patient-edit-form';

const PatientsPage = () => {
    const { t, i18n } = useTranslation();
    const location = useLocation();
    const navigate = useNavigate();

    const [patients, setPatients] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [searchInput, setSearchInput] = useState('');
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalRecords, setTotalRecords] = useState(0);

    // modal: null | 'create' | 'edit' | 'view' | 'delete'; the dashboard's "register patient" shortcut opens 'create'
    const openCreateRequested = Boolean(location.state?.openCreate);
    const [modal, setModal] = useState(openCreateRequested ? 'create' : null);
    const [selectedPatient, setSelectedPatient] = useState(null);
    const [actionLoading, setActionLoading] = useState(false);
    const [actionError, setActionError] = useState(null);
    const [pendingDuplicate, setPendingDuplicate] = useState(null);
    // Upcoming appointments a deactivation would cancel: undefined while unknown (loading or failed)
    const [upcomingCount, setUpcomingCount] = useState(undefined);
    const { notice, show: showNotice, clear: clearNotice } = useNotice();

    const requestId = useRef(0);
    const impactRequest = useRef(0);
    const createBodyTop = useRef(null);
    const createAnywayButton = useRef(null);

    const fetchPatients = useCallback(async () => {
        const currentRequest = ++requestId.current;
        setLoading(true);
        setLoadError(null);
        try {
            const response = await searchPatients({ page, limit: PAGE_SIZE, search: query });
            if (currentRequest !== requestId.current) return;
            setPatients(response?.data || []);
            setTotalPages(Math.max(1, response?.pagination?.totalPages || 1));
            setTotalRecords(response?.pagination?.total || 0);
        } catch (error) {
            if (currentRequest !== requestId.current) return;
            setPatients([]);
            setLoadError(error);
        } finally {
            if (currentRequest === requestId.current) setLoading(false);
        }
    }, [page, query]);

    useEffect(() => {
        fetchPatients();
    }, [fetchPatients]);

    // Consume the shortcut so a reload or Back does not reopen the form
    useEffect(() => {
        if (!openCreateRequested) return;
        navigate(location.pathname, { replace: true, state: null });
    }, [openCreateRequested, location.pathname, navigate]);

    const handleSearch = (event) => {
        event.preventDefault();
        setPage(1);
        setQuery(searchInput.trim());
    };

    const loadDeactivationImpact = async (hn) => {
        const current = ++impactRequest.current;
        setUpcomingCount(undefined);
        try {
            const response = await getPatientDeactivationImpact(hn);
            if (current === impactRequest.current) setUpcomingCount(response?.data?.upcomingAppointments);
        } catch {
            // The dialog then warns without a number; deactivation itself still works
        }
    };

    const openModal = (type, patient = null) => {
        setSelectedPatient(patient);
        setActionError(null);
        setPendingDuplicate(null);
        clearNotice();
        setModal(type);
        if (type === 'delete' && patient) loadDeactivationImpact(patient.hn);
    };
    const closeModal = () => setModal(null);

    const runAction = async (action) => {
        setActionLoading(true);
        setActionError(null);
        try {
            const result = await action();
            setModal(null);
            fetchPatients();
            return { result };
        } catch (error) {
            setActionError(error);
            return { error };
        } finally {
            setActionLoading(false);
        }
    };

    const bookAppointment = (patient) => {
        navigate('/dashboard/appointments', { state: { openCreate: true, patient } });
    };
    const addTreatment = (patient) => {
        navigate('/dashboard/treatments', { state: { patientHN: patient.hn, openAdd: true } });
    };

    // The new HN, with the two things staff usually do next one click away
    const announceRegistered = (patient) => {
        if (!patient?.hn) return;
        const name = personName(patient);
        showNotice({
            message: t('clinicalFlow.patient.registered', { name, hn: patient.hn }),
            actions: [
                { label: t('clinicalFlow.patient.bookAppointment'), onClick: () => bookAppointment(patient) },
                { label: t('clinicalFlow.patient.addTreatment'), onClick: () => addTreatment(patient) },
            ],
        }, null);
    };

    const handleCreate = async (data) => {
        setPendingDuplicate(null);
        const { result, error } = await runAction(() => createPatient(data));
        if (error?.status === 409) setPendingDuplicate(data);
        else if (!error) announceRegistered(result?.data);
    };

    const handleCreateDuplicate = async () => {
        const data = pendingDuplicate;
        setPendingDuplicate(null);
        const { result, error } = await runAction(() => createPatient({ ...data, force: true }));
        if (!error) announceRegistered(result?.data);
    };

    // A server error or the duplicate prompt appears where staff can see it: the error at the top
    // of the scrolled form, the "register anyway" choice in the pinned footer (focused).
    useEffect(() => {
        if (modal !== 'create' || !actionError) return;
        const body = createBodyTop.current?.closest('.overflow-y-auto');
        if (body) body.scrollTop = 0;
    }, [modal, actionError]);
    useEffect(() => {
        if (pendingDuplicate) createAnywayButton.current?.focus();
    }, [pendingDuplicate]);

    const handleUpdate = async (data) => {
        const patient = selectedPatient;
        const { error } = await runAction(() => updatePatient(patient.hn, data));
        // 409 on an update means the chosen login account already belongs to another patient
        if (error?.status === 409 && 'userId' in data) {
            setActionError({ ...error, message: t('patientsPage.portalConflict') });
        } else if (!error) {
            showNotice(t('clinicalFlow.patient.updated', { name: personName(patient) }));
        }
    };
    const handleDelete = async () => {
        const patient = selectedPatient;
        const { result: response, error } = await runAction(() => deletePatient(patient.hn));
        if (error) return;
        const cancelled = response?.data?.cancelledAppointments ?? 0;
        showNotice(cancelled > 0
            ? t('patientsPage.deactivated.withCancellations', { name: personName(patient), hn: patient.hn, count: cancelled })
            : t('patientsPage.deactivated.noCancellations', { name: personName(patient), hn: patient.hn }), 10000);
    };

    const upcomingWarning = () => {
        if (upcomingCount === undefined) return t('patientsPage.modal.upcomingUnknown');
        if (upcomingCount === 0) return t('patientsPage.modal.upcomingNone');
        return t('patientsPage.modal.upcomingCount', { count: upcomingCount });
    };

    const ageAndGender = (patient) => {
        const age = ageInYears(patient.dateOfBirth);
        const gender = patient.gender ? t(`patientForm.options.${patient.gender}`) : '-';
        return `${age === null ? '-' : t('patientsPage.age', { count: age })} / ${gender}`;
    };

    const rowActions = (patient, compact = false) => (
        <>
            {!compact && (
                <>
                    <button
                        type="button"
                        onClick={() => bookAppointment(patient)}
                        className={ICON_BUTTON}
                        aria-label={t('clinicalFlow.patient.bookLabel', { name: personName(patient) })}
                        title={t('clinicalFlow.patient.bookAppointment')}
                    >
                        <CalendarPlus size={18} aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => addTreatment(patient)}
                        className={ICON_BUTTON}
                        aria-label={t('clinicalFlow.patient.addTreatmentLabel', { name: personName(patient) })}
                        title={t('clinicalFlow.patient.addTreatment')}
                    >
                        <Stethoscope size={18} aria-hidden="true" />
                    </button>
                </>
            )}
            <button
                type="button"
                onClick={() => openModal('view', patient)}
                className={compact ? `${BUTTON_SECONDARY} flex-1` : ICON_BUTTON}
                aria-label={compact ? undefined : t('patientsPage.actions.viewLabel', { name: personName(patient) })}
            >
                <Eye size={18} aria-hidden="true" />
                {compact && t('patientsPage.actions.view')}
            </button>
            <button
                type="button"
                onClick={() => openModal('edit', patient)}
                className={compact ? `${BUTTON_SECONDARY} flex-1` : ICON_BUTTON}
                aria-label={compact ? undefined : t('patientsPage.actions.editLabel', { name: personName(patient) })}
            >
                <Edit size={18} aria-hidden="true" />
                {compact && t('patientsPage.actions.edit')}
            </button>
            <button
                type="button"
                onClick={() => openModal('delete', patient)}
                className={`${ICON_BUTTON} hover:!bg-white hover:!text-status-danger`}
                aria-label={t('patientsPage.actions.deactivateLabel', { name: personName(patient) })}
            >
                <Trash2 size={18} aria-hidden="true" />
            </button>
        </>
    );

    let content;
    if (loading) {
        content = (
            <div className="flex justify-center py-20" role="status">
                <Loader2 className="h-10 w-10 animate-spin text-brand" aria-hidden="true" />
                <span className="sr-only">{t('patientsPage.loading')}</span>
            </div>
        );
    } else if (loadError) {
        content = null;
    } else if (patients.length === 0) {
        content = (
            <div className="rounded-xl border border-dashed border-brand-light bg-white p-12 text-center">
                <User className="mx-auto mb-4 h-12 w-12 text-brand" aria-hidden="true" />
                <h2 className="text-lg font-semibold leading-[1.4] text-brand-dark">{t('patientsPage.noData')}</h2>
                <p className="mt-1 text-body">{t('patientsPage.noDataDesc')}</p>
            </div>
        );
    } else {
        content = (
            <>
                <div className={`${CARD} hidden overflow-x-auto lg:block`}>
                    <table className="w-full border-collapse text-left">
                        <thead>
                            <tr className="border-b border-brand-light bg-brand-light text-sm text-brand-dark">
                                <th scope="col" className="px-6 py-4 font-medium">{t('patientsPage.table.hn')}</th>
                                <th scope="col" className="px-6 py-4 font-medium">{t('patientsPage.table.name')}</th>
                                <th scope="col" className="px-6 py-4 font-medium">{t('patientsPage.table.ageGender')}</th>
                                <th scope="col" className="px-6 py-4 font-medium">{t('patientsPage.table.contact')}</th>
                                <th scope="col" className="px-6 py-4 font-medium">{t('patientsPage.table.registered')}</th>
                                <th scope="col" className="px-6 py-4 text-right font-medium">{t('patientsPage.table.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-brand-light">
                            {patients.map((patient) => (
                                <tr key={patient.hn} className="transition-colors hover:bg-brand-light/20">
                                    <td className="px-6 py-4">
                                        <span className="whitespace-nowrap rounded-lg bg-brand-light px-2 py-1 tabular-nums text-sm font-medium text-brand-dark">{patient.hn}</span>
                                    </td>
                                    <td className="px-6 py-4 font-medium text-body">{patientTitle(patient.title, t)} {personName(patient)}</td>
                                    <td className="px-6 py-4 text-sm text-body">{ageAndGender(patient)}</td>
                                    <td className="px-6 py-4 text-sm text-body">
                                        {patient.phone
                                            ? <a href={`tel:${patient.phone}`} className="block whitespace-nowrap text-brand-dark underline-offset-2 hover:text-brand hover:underline">{patient.phone}</a>
                                            : <span className="block">-</span>}
                                        <span className="block text-xs">{patient.email || '-'}</span>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-body">{formatDate(patient.created_at || patient.createdAt, i18n.language)}</td>
                                    <td className="px-6 py-4">
                                        <div className="flex items-center justify-end gap-1">{rowActions(patient)}</div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:hidden">
                    {patients.map((patient) => (
                        <li key={patient.hn} className={`${CARD} p-5`}>
                            <span className="mb-2 inline-block rounded-lg bg-brand-light px-2 py-0.5 text-xs font-medium text-brand-dark">{patient.hn}</span>
                            <h2 className="text-lg font-semibold leading-[1.4] text-brand-dark">{patientTitle(patient.title, t)} {personName(patient)}</h2>
                            <p className="text-sm text-body">{ageAndGender(patient)}</p>
                            {patient.phone && (
                                <a
                                    href={`tel:${patient.phone}`}
                                    className="my-4 flex min-h-[44px] items-center gap-2 rounded-lg border border-brand-light p-3 text-sm text-brand-dark transition-colors hover:bg-brand-light/40"
                                >
                                    <Phone className="h-4 w-4 text-brand" aria-hidden="true" />
                                    {patient.phone}
                                </a>
                            )}
                            <div className="mb-2 flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => bookAppointment(patient)}
                                    className={`${BUTTON_PRIMARY} flex-1 px-3`}
                                    aria-label={t('clinicalFlow.patient.bookLabel', { name: personName(patient) })}
                                >
                                    <CalendarPlus size={18} aria-hidden="true" />
                                    {t('clinicalFlow.patient.bookAppointment')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => addTreatment(patient)}
                                    className={`${BUTTON_SECONDARY} flex-1 px-3`}
                                    aria-label={t('clinicalFlow.patient.addTreatmentLabel', { name: personName(patient) })}
                                >
                                    <Stethoscope size={18} aria-hidden="true" />
                                    {t('clinicalFlow.patient.addTreatment')}
                                </button>
                            </div>
                            <div className="flex gap-2 border-t border-brand-light pt-3">{rowActions(patient, true)}</div>
                        </li>
                    ))}
                </ul>

                {totalPages > 1 && (
                    <nav className={`${CARD} mt-6 flex items-center justify-between p-4`} aria-label={t('patientsPage.paginationLabel')}>
                        <button
                            type="button"
                            onClick={() => setPage((current) => Math.max(1, current - 1))}
                            disabled={page === 1}
                            className={ICON_BUTTON}
                            aria-label={t('patientsPage.previousPage')}
                        >
                            <ChevronLeft size={20} aria-hidden="true" />
                        </button>
                        <span className="text-sm font-medium text-body">{t('patientsPage.pagination', { page, total: totalPages })}</span>
                        <button
                            type="button"
                            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                            disabled={page === totalPages}
                            className={ICON_BUTTON}
                            aria-label={t('patientsPage.nextPage')}
                        >
                            <ChevronRight size={20} aria-hidden="true" />
                        </button>
                    </nav>
                )}
            </>
        );
    }

    return (
        <DashboardLayout title={t('patientsPage.title')}>
            <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="flex items-center gap-3 text-2xl font-semibold leading-[1.4] text-brand-dark sm:text-3xl">
                        {t('patientsPage.title')}
                        <span className="rounded-full bg-brand-light px-2 py-0.5 text-sm font-normal text-brand-dark">{totalRecords}</span>
                    </h1>
                    <p className="mt-1 text-body">{t('patientsPage.subtitle')}</p>
                </div>
                <button type="button" onClick={() => openModal('create')} className={BUTTON_PRIMARY}>
                    <Plus size={20} aria-hidden="true" />
                    {t('patientsPage.newPatient')}
                </button>
            </div>

            <form onSubmit={handleSearch} className={`${CARD} mb-6 flex flex-col gap-4 p-4 sm:flex-row`} role="search">
                <label htmlFor="patients-search" className="sr-only">{t('patientsPage.searchPlaceholder')}</label>
                <div className="relative flex-grow">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-brand" aria-hidden="true" />
                    <input
                        id="patients-search"
                        type="search"
                        placeholder={t('patientsPage.searchPlaceholder')}
                        value={searchInput}
                        onChange={(event) => setSearchInput(event.target.value)}
                        className={`${INPUT} pl-10`}
                    />
                </div>
                <button type="submit" className={BUTTON_SECONDARY}>{t('patientsPage.search')}</button>
            </form>

            <LiveNotice notice={notice} onDismiss={clearNotice} />

            <ErrorNotice error={loadError} title={t('patientsPage.loadFailed')} onRetry={fetchPatients} />
            {content}

            <Modal
                open={modal === 'create'}
                onClose={closeModal}
                title={t('patientsPage.modal.createTitle')}
                error={actionError}
                size="xl"
                footer={pendingDuplicate ? (
                    <>
                        <p className="text-sm text-body sm:mr-auto">{t('patientsPage.modal.duplicateHint')}</p>
                        <button type="button" onClick={closeModal} className={BUTTON_SECONDARY} disabled={actionLoading}>
                            {t('common.cancel')}
                        </button>
                        <button ref={createAnywayButton} type="button" onClick={handleCreateDuplicate} className={BUTTON_PRIMARY} disabled={actionLoading}>
                            {actionLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                            {t('patientsPage.modal.createAnyway')}
                        </button>
                    </>
                ) : (
                    <>
                        <button type="button" onClick={closeModal} className={BUTTON_SECONDARY} disabled={actionLoading}>
                            {t('common.cancel')}
                        </button>
                        <button type="submit" form={CREATE_FORM_ID} className={BUTTON_PRIMARY} disabled={actionLoading}>
                            {actionLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                            {t('patientsPage.modal.register')}
                        </button>
                    </>
                )}
            >
                <div ref={createBodyTop} />
                <PatientForm formId={CREATE_FORM_ID} onSubmit={handleCreate} onCancel={closeModal} isLoading={actionLoading} />
            </Modal>

            <Modal
                open={modal === 'edit' && Boolean(selectedPatient)}
                onClose={closeModal}
                title={`${t('patientsPage.modal.editTitle')} · ${selectedPatient?.hn || ''}`}
                error={actionError}
                size="xl"
                footer={(
                    <>
                        <button type="button" onClick={closeModal} className={BUTTON_SECONDARY} disabled={actionLoading}>
                            {t('common.cancel')}
                        </button>
                        <button type="submit" form={EDIT_FORM_ID} className={BUTTON_PRIMARY} disabled={actionLoading}>
                            {actionLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                            {t('common.save')}
                        </button>
                    </>
                )}
            >
                <PatientEditForm key={selectedPatient?.hn} formId={EDIT_FORM_ID} patient={selectedPatient} onSubmit={handleUpdate} onCancel={closeModal} isLoading={actionLoading} />
            </Modal>

            <ViewPatientModal
                isOpen={modal === 'view'}
                onClose={closeModal}
                patient={selectedPatient}
                onBookAppointment={bookAppointment}
                onAddTreatment={addTreatment}
            />

            <Modal
                open={modal === 'delete' && Boolean(selectedPatient)}
                onClose={closeModal}
                title={t('patientsPage.modal.deleteTitle')}
                error={actionError}
                size="sm"
                footer={(
                    <>
                        <button type="button" onClick={closeModal} className={BUTTON_SECONDARY} disabled={actionLoading}>
                            {t('patientsPage.modal.cancel')}
                        </button>
                        <button type="button" onClick={handleDelete} className={BUTTON_DANGER} disabled={actionLoading}>
                            {actionLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                            {t('patientsPage.modal.deactivate')}
                        </button>
                    </>
                )}
            >
                <p className="text-body">
                    {t('patientsPage.modal.deleteConfirm')}{' '}
                    <span className="font-medium text-brand-dark">{personName(selectedPatient)}</span> ({selectedPatient?.hn})?{' '}
                    {t('patientsPage.modal.deleteWarning')}
                </p>
                <div className="mt-4 flex gap-3 rounded-lg border border-status-warning bg-white p-3 text-sm text-body">
                    <CalendarX size={20} className="shrink-0 text-status-warning" aria-hidden="true" />
                    <div>
                        <p className="font-medium text-brand-dark" data-testid="deactivate-upcoming">{upcomingWarning()}</p>
                        <p className="mt-1">{t('patientsPage.modal.noRestore')}</p>
                    </div>
                </div>
            </Modal>
        </DashboardLayout>
    );
};

export default PatientsPage;
