import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Stethoscope, Eye, Edit, Phone, Filter, ChevronLeft, ChevronRight, Plus, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import StatusBadge from '../components/StatusBadge';
import ViewDetailsModal from '../components/ViewDetailsModal';
import UpdateStatusModal from '../components/UpdateStatusModal';
import CreateRequestModal from '../components/CreateRequestModal';
import ErrorNotice from '../components/ui/ErrorNotice';
import LiveNotice from '../components/LiveNotice';
import useNotice from '../utils/useNotice';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, ICON_BUTTON, INPUT } from '../components/ui/styles';
import { getAppointmentRequests } from '../services/api';
import { formatDate, personName, toTime24h } from '../components/clinical/format';
import useBookableServices from '../utils/useBookableServices';
import { REQUEST_STATUSES } from '../components/clinical/status';

const PAGE_SIZE = 10;

const QueueDashboard = () => {
    const { t, i18n } = useTranslation();
    const { labelFor: labelForService } = useBookableServices();
    const navigate = useNavigate();

    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const [statusFilter, setStatusFilter] = useState('');
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);

    // modal: null | 'view' | 'update' | 'create'
    const [modal, setModal] = useState(null);
    const [selectedRequest, setSelectedRequest] = useState(null);
    const { notice, show: showNotice, clear: clearNotice } = useNotice();

    const fetchRequests = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const params = { page, limit: PAGE_SIZE };
            if (statusFilter) params.status = statusFilter;
            const response = await getAppointmentRequests(params);
            setRequests(response?.data || []);
            setTotalPages(Math.max(1, response?.pagination?.totalPages || 1));
        } catch (fetchError) {
            setRequests([]);
            setError(fetchError);
        } finally {
            setLoading(false);
        }
    }, [page, statusFilter]);

    useEffect(() => {
        fetchRequests();
    }, [fetchRequests]);

    const openModal = (type, request = null) => {
        setSelectedRequest(request);
        setModal(type);
    };
    const closeModal = () => setModal(null);

    const startTreatment = (request) => {
        const patientHN = request.appointment?.patientHN;
        navigate('/dashboard/treatments', { state: patientHN ? { patientHN } : { searchTerm: request.name } });
    };

    const serviceLabel = (request) => labelForService(request.serviceType);

    const preferredDate = (request) => formatDate(request.preferredDate, i18n.language);
    const preferredTime = (request) => toTime24h(request.preferredTime) || request.preferredTime;

    const desktopActions = (request) => (
        <div className="flex items-center justify-end gap-1">
            <button type="button" onClick={() => openModal('view', request)} className={ICON_BUTTON} aria-label={t('queueDashboard.actions.viewLabel', { name: request.name })}>
                <Eye size={18} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => openModal('update', request)} className={ICON_BUTTON} aria-label={t('queueDashboard.actions.updateLabel', { name: request.name })}>
                <Edit size={18} aria-hidden="true" />
            </button>
            {request.phone && (
                <a href={`tel:${request.phone}`} className={ICON_BUTTON} aria-label={t('queueDashboard.actions.callLabel', { name: request.name })}>
                    <Phone size={18} aria-hidden="true" />
                </a>
            )}
            {request.status === 'confirmed' && (
                <button type="button" onClick={() => startTreatment(request)} className={ICON_BUTTON} aria-label={t('queueDashboard.actions.startTreatmentLabel', { name: request.name })}>
                    <Stethoscope size={18} aria-hidden="true" />
                </button>
            )}
        </div>
    );

    let content;
    if (loading) {
        content = (
            <div className="flex justify-center py-20" role="status">
                <Loader2 className="h-12 w-12 animate-spin text-brand" aria-hidden="true" />
                <span className="sr-only">{t('queueDashboard.loading')}</span>
            </div>
        );
    } else if (error) {
        content = null;
    } else if (requests.length === 0) {
        content = (
            <div className="rounded-xl border border-dashed border-brand-light bg-white p-12 text-center text-body">
                {t('queueDashboard.table.noData')}
            </div>
        );
    } else {
        content = (
            <>
                <div className={`${CARD} hidden overflow-hidden lg:block`}>
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                            <thead>
                                <tr className="border-b border-brand-light bg-brand-light text-sm text-brand-dark">
                                    <th scope="col" className="px-4 py-4 font-medium">{t('queueDashboard.table.requestId')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium">{t('queueDashboard.table.patient')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium">{t('queueDashboard.table.contact')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium">{t('queueDashboard.table.date')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium">{t('queueDashboard.table.service')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium">{t('queueDashboard.table.dentist')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium">{t('queueDashboard.table.status')}</th>
                                    <th scope="col" className="px-4 py-4 text-right font-medium">{t('queueDashboard.table.actions')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-light">
                                {requests.map((request) => (
                                    <tr key={request.id} className="transition-colors hover:bg-brand-light/20">
                                        <td className="px-4 py-4 whitespace-nowrap text-sm font-medium text-body">{request.requestId}</td>
                                        <td className="px-4 py-4 text-sm text-body">{request.name}</td>
                                        <td className="px-4 py-4 text-sm text-body">
                                            {request.phone
                                                ? <a href={`tel:${request.phone}`} className="block whitespace-nowrap text-brand-dark underline-offset-2 hover:text-brand hover:underline">{request.phone}</a>
                                                : <span className="block">-</span>}
                                            <span className="block text-xs">{request.email}</span>
                                        </td>
                                        <td className="px-4 py-4 text-sm text-body">
                                            <span className="block">{preferredDate(request)}</span>
                                            <span className="block text-xs">{preferredTime(request)}</span>
                                        </td>
                                        <td className="px-4 py-4 text-sm text-body">{serviceLabel(request)}</td>
                                        <td className="px-4 py-4 text-sm">
                                            {request.appointment?.dentist ? (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-brand-light px-2.5 py-1 text-xs font-medium text-brand-dark">
                                                    <Stethoscope size={14} className="text-brand" aria-hidden="true" />
                                                    {personName(request.appointment.dentist)}
                                                </span>
                                            ) : (
                                                <span className="text-xs text-body">-</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-4"><StatusBadge status={request.status} /></td>
                                        <td className="px-4 py-4">{desktopActions(request)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:hidden">
                    {requests.map((request) => (
                        <li key={request.id} className={`${CARD} p-5`}>
                            <div className="mb-4 flex items-start justify-between gap-3">
                                <div>
                                    <span className="mb-2 inline-block rounded-full bg-brand-light px-2 py-0.5 text-xs font-medium text-brand-dark">{request.requestId}</span>
                                    <h2 className="font-medium text-brand-dark">{request.name}</h2>
                                </div>
                                <StatusBadge status={request.status} />
                            </div>
                            <dl className="mb-4 space-y-2 text-sm text-body">
                                <div className="flex items-center gap-2">
                                    <dt className="sr-only">{t('queueDashboard.table.date')}</dt>
                                    <Calendar className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                                    <dd>{t('queueDashboard.dateAtTime', { date: preferredDate(request), time: preferredTime(request) })}</dd>
                                </div>
                                <div className="flex items-center gap-2">
                                    <dt className="sr-only">{t('queueDashboard.table.service')}</dt>
                                    <Stethoscope className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                                    <dd>{serviceLabel(request)}</dd>
                                </div>
                                <div className="flex items-center gap-2">
                                    <dt className="sr-only">{t('queueDashboard.table.contact')}</dt>
                                    <Phone className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                                    <dd>
                                        {request.phone ? (
                                            <a
                                                href={`tel:${request.phone}`}
                                                className="inline-flex min-h-[44px] items-center text-brand-dark underline underline-offset-2 hover:text-brand"
                                            >
                                                {request.phone}
                                            </a>
                                        ) : '-'}
                                    </dd>
                                </div>
                            </dl>
                            <div className="flex flex-wrap gap-2 border-t border-brand-light pt-4">
                                <button type="button" onClick={() => openModal('view', request)} className={`${BUTTON_SECONDARY} flex-1`}>
                                    {t('queueDashboard.actions.view')}
                                </button>
                                <button type="button" onClick={() => openModal('update', request)} className={`${BUTTON_SECONDARY} flex-1`}>
                                    {t('queueDashboard.actions.update')}
                                </button>
                                {request.status === 'confirmed' && (
                                    <button type="button" onClick={() => startTreatment(request)} className={`${BUTTON_PRIMARY} flex-1`}>
                                        {t('queueDashboard.actions.startTreatment')}
                                    </button>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>

                {totalPages > 1 && (
                    <nav className={`${CARD} mt-6 flex items-center justify-between p-4`} aria-label={t('queueDashboard.paginationLabel')}>
                        <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1} className={ICON_BUTTON} aria-label={t('queueDashboard.previousPage')}>
                            <ChevronLeft size={20} aria-hidden="true" />
                        </button>
                        <span className="text-sm font-medium text-body">{t('queueDashboard.pagination', { page, total: totalPages })}</span>
                        <button type="button" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page === totalPages} className={ICON_BUTTON} aria-label={t('queueDashboard.nextPage')}>
                            <ChevronRight size={20} aria-hidden="true" />
                        </button>
                    </nav>
                )}
            </>
        );
    }

    return (
        <DashboardLayout title={t('queueDashboard.title')}>
            <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <h1 className="text-2xl font-semibold leading-[1.4] text-brand-dark sm:text-3xl">{t('queueDashboard.header')}</h1>
                    <p className="mt-1 text-body">{t('queueDashboard.subtitle')}</p>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="relative">
                        <label htmlFor="queue-status-filter" className="sr-only">{t('queueDashboard.filterLabel')}</label>
                        <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" aria-hidden="true" />
                        <select
                            id="queue-status-filter"
                            value={statusFilter}
                            onChange={(event) => {
                                setStatusFilter(event.target.value);
                                setPage(1);
                            }}
                            className={`${INPUT} pl-10 sm:w-52`}
                        >
                            <option value="">{t('queueDashboard.filter.all')}</option>
                            {REQUEST_STATUSES.map((status) => (
                                <option key={status} value={status}>{t(`queueDashboard.filter.${status}`)}</option>
                            ))}
                        </select>
                    </div>
                    <button type="button" onClick={() => openModal('create')} className={BUTTON_PRIMARY}>
                        <Plus size={18} aria-hidden="true" />
                        {t('queueDashboard.newWalkin')}
                    </button>
                </div>
            </div>

            <LiveNotice notice={notice} onDismiss={clearNotice} />
            <ErrorNotice error={error} title={t('queueDashboard.loadFailed')} onRetry={fetchRequests} />
            {content}

            <ViewDetailsModal isOpen={modal === 'view'} onClose={closeModal} request={selectedRequest} />
            <UpdateStatusModal isOpen={modal === 'update'} onClose={closeModal} request={selectedRequest} onStatusUpdate={fetchRequests} />
            <CreateRequestModal
                isOpen={modal === 'create'}
                onClose={closeModal}
                onSuccess={(appointment, message) => showNotice({
                    message,
                    actions: [{ label: t('clinicalFlow.dashboard.openTodaysQueue'), onClick: () => navigate('/dashboard/treatments') }],
                }, 10000)}
            />
        </DashboardLayout>
    );
};

export default QueueDashboard;
