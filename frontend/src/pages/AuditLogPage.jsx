import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, History, Loader2, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import ErrorNotice from '../components/ui/ErrorNotice';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, INPUT, LABEL } from '../components/ui/styles';
import { formatDate, formatDateTime } from '../components/clinical/format';
import { getStatusDefinition } from '../components/clinical/status';
import { fieldLabel } from '../services/errorMessages';
import { getAuditLogs } from '../services/api';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from './auditLogFilters';

const PAGE_SIZE = 25;
const EMPTY_FILTERS = { from: '', to: '', actor: '', action: '', entityType: '' };
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// Login failures stand out; everything else uses the calm brand colours.
// Same pill as StatusBadge (rounded-full, px-2.5 py-0.5, text-xs, half-opacity status border).
const ACTION_BADGE = {
    LOGIN_FAILURE: 'bg-white text-status-danger border-status-danger/50',
    DELETE: 'bg-white text-brand-dark border-brand-dark',
    SUSPEND: 'bg-white text-brand-dark border-brand-dark'
};
const DEFAULT_BADGE = 'bg-brand-light text-brand-dark border-brand-light';

const toParams = (filters, page) => {
    const params = { page, limit: PAGE_SIZE };
    Object.entries(filters).forEach(([key, value]) => {
        const trimmed = String(value || '').trim();
        if (trimmed) params[key] = trimmed;
    });
    return params;
};

/** One value of a change, readable in the active language. */
const STATUS_TYPE_BY_ENTITY = { appointment_request: 'request', appointment: 'appointment', treatment: 'treatment', invoice: 'invoice' };

const useValueFormatter = (entityType) => {
    const { t, i18n } = useTranslation();
    return (value, field) => {
        const statusType = field === 'status' && typeof value === 'string' ? STATUS_TYPE_BY_ENTITY[entityType] : null;
        if (statusType) {
            const { labelKey } = getStatusDefinition(statusType, value);
            if (labelKey) return t(labelKey);
        }
        if (value === null || value === undefined || value === '') return t('auditLog.details.empty');
        if (typeof value === 'boolean') return value ? t('auditLog.details.yes') : t('auditLog.details.no');
        if (Array.isArray(value)) return value.join(', ');
        if (typeof value === 'string' && DATE_ONLY.test(value)) return formatDate(value, i18n.language);
        return String(value);
    };
};

/** Human-readable lines describing what an entry changed (never more than the server stored). */
const ChangeSummary = ({ entry }) => {
    const { t } = useTranslation();
    const formatValue = useValueFormatter(entry.entityType);
    const changes = entry.changes || {};
    const fields = Array.isArray(changes.fields) ? changes.fields : [];
    const before = changes.before || {};
    const after = changes.after || {};
    const metadata = changes.metadata || {};
    const lines = [];

    // Internal ids (appointmentId, patientId ...) carry no meaning for staff and are not shown.
    const isInternalId = (field) => /Id$/.test(field);
    const visibleFields = fields.filter((field) => !isInternalId(field));
    const valued = visibleFields.filter((field) => field in before || field in after);
    valued.forEach((field) => {
        const from = field in before ? formatValue(before[field], field) : null;
        const to = field in after ? formatValue(after[field], field) : null;
        lines.push(`${fieldLabel(field)}: ${[from, to].filter((part) => part !== null).join(' → ')}`);
    });
    const unvalued = visibleFields.filter((field) => !valued.includes(field));
    if (unvalued.length > 0) {
        lines.push(t('auditLog.details.fields', { fields: unvalued.map(fieldLabel).join(', ') }));
    }
    Object.entries(metadata).forEach(([key, value]) => {
        if (key === 'reason') {
            lines.push(t('auditLog.details.reason', { reason: t(`auditLog.reasons.${value}`, { defaultValue: String(value) }) }));
            return;
        }
        const labelKey = `auditLog.metadata.${key}`;
        // Internal ids (paymentId, dentistUserId ...) have no label and are not shown.
        const label = t(labelKey, { defaultValue: '' });
        if (label) lines.push(`${label}: ${formatValue(value)}`);
    });

    if (lines.length === 0) {
        return <span className="text-body">{t('auditLog.details.none')}</span>;
    }
    return (
        <ul className="space-y-0.5">
            {lines.map((line, index) => <li key={index} className="break-words">{line}</li>)}
        </ul>
    );
};

const ActionBadge = ({ action }) => {
    const { t } = useTranslation();
    return (
        <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${ACTION_BADGE[action] || DEFAULT_BADGE}`}>
            {t(`auditLog.actions.${action}`, { defaultValue: action })}
        </span>
    );
};

const ActorCell = ({ actor }) => {
    const { t } = useTranslation();
    if (!actor || !actor.username) {
        return <span className="text-body">{t('auditLog.unknownActor')}</span>;
    }
    return (
        <div>
            <div className="font-medium text-body">{actor.username}</div>
            {actor.role && <div className="text-sm text-body/80">{t(`staffDashboard.role.${actor.role}`, { defaultValue: actor.role })}</div>}
        </div>
    );
};

const EntityCell = ({ entry }) => {
    const { t } = useTranslation();
    return (
        <div>
            <div className="text-body">{t(`auditLog.entities.${entry.entityType}`, { defaultValue: entry.entityType })}</div>
            {entry.entityId && <div className="text-xs text-body break-all tabular-nums">{entry.entityId}</div>}
        </div>
    );
};

const AuditLogPage = () => {
    const { t, i18n } = useTranslation();
    const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
    const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
    const [page, setPage] = useState(1);
    const [entries, setEntries] = useState([]);
    const [pagination, setPagination] = useState({ total: 0, page: 1, totalPages: 0, limit: PAGE_SIZE });
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);

    const fetchEntries = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const result = await getAuditLogs(toParams(appliedFilters, page));
            setEntries(Array.isArray(result?.data) ? result.data : []);
            setPagination(result?.pagination || { total: 0, page, totalPages: 0, limit: PAGE_SIZE });
        } catch (error) {
            setEntries([]);
            setLoadError({ message: error.message || t('auditLog.loadFailed'), details: error.details });
        } finally {
            setLoading(false);
        }
    }, [appliedFilters, page, t]);

    useEffect(() => {
        fetchEntries();
    }, [fetchEntries]);

    const setDraft = (field) => (event) => setDraftFilters((previous) => ({ ...previous, [field]: event.target.value }));

    const applyFilters = (event) => {
        event.preventDefault();
        setPage(1);
        setAppliedFilters({ ...draftFilters });
    };

    const resetFilters = () => {
        setDraftFilters(EMPTY_FILTERS);
        setAppliedFilters(EMPTY_FILTERS);
        setPage(1);
    };

    const totalPages = Math.max(pagination.totalPages || 0, 1);
    const firstShown = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
    const lastShown = Math.min(pagination.page * pagination.limit, pagination.total);

    return (
        <DashboardLayout title={t('auditLog.title')}>
            <div className="mb-8">
                <h1 className="text-2xl sm:text-3xl font-semibold leading-[1.4] text-brand-dark flex items-center gap-3">
                    <History className="text-brand" aria-hidden="true" />
                    {t('auditLog.title')}
                </h1>
                <p className="text-body mt-1">{t('auditLog.subtitle')}</p>
            </div>

            <form onSubmit={applyFilters} className={`${CARD} p-4 mb-6`} aria-label={t('auditLog.filters.title')}>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                    <div>
                        <label htmlFor="audit-from" className={LABEL}>{t('auditLog.filters.from')}</label>
                        <input id="audit-from" type="date" value={draftFilters.from} onChange={setDraft('from')} max={draftFilters.to || undefined} className={INPUT} />
                    </div>
                    <div>
                        <label htmlFor="audit-to" className={LABEL}>{t('auditLog.filters.to')}</label>
                        <input id="audit-to" type="date" value={draftFilters.to} onChange={setDraft('to')} min={draftFilters.from || undefined} className={INPUT} />
                    </div>
                    <div>
                        <label htmlFor="audit-actor" className={LABEL}>{t('auditLog.filters.actor')}</label>
                        <input
                            id="audit-actor"
                            type="search"
                            value={draftFilters.actor}
                            onChange={setDraft('actor')}
                            placeholder={t('auditLog.filters.actorPlaceholder')}
                            maxLength={50}
                            className={INPUT}
                        />
                    </div>
                    <div>
                        <label htmlFor="audit-action" className={LABEL}>{t('auditLog.filters.action')}</label>
                        <select id="audit-action" value={draftFilters.action} onChange={setDraft('action')} className={INPUT}>
                            <option value="">{t('auditLog.filters.all')}</option>
                            {AUDIT_ACTIONS.map((action) => (
                                <option key={action} value={action}>{t(`auditLog.actions.${action}`)}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label htmlFor="audit-entity" className={LABEL}>{t('auditLog.filters.entityType')}</label>
                        <select id="audit-entity" value={draftFilters.entityType} onChange={setDraft('entityType')} className={INPUT}>
                            <option value="">{t('auditLog.filters.all')}</option>
                            {AUDIT_ENTITY_TYPES.map((type) => (
                                <option key={type} value={type}>{t(`auditLog.entities.${type}`)}</option>
                            ))}
                        </select>
                    </div>
                </div>
                <div className="mt-4 flex flex-col sm:flex-row gap-3 sm:justify-end">
                    <button type="button" onClick={resetFilters} className={BUTTON_SECONDARY}>{t('auditLog.filters.reset')}</button>
                    <button type="submit" className={BUTTON_PRIMARY}>
                        <Search size={18} aria-hidden="true" />
                        {t('auditLog.filters.apply')}
                    </button>
                </div>
            </form>

            {loading ? (
                <div className="flex flex-col items-center gap-3 py-20" role="status" aria-live="polite">
                    <Loader2 className="h-10 w-10 text-brand animate-spin" aria-hidden="true" />
                    <span className="text-body">{t('auditLog.loading')}</span>
                </div>
            ) : loadError ? (
                <ErrorNotice error={loadError} title={t('auditLog.loadFailed')} onRetry={fetchEntries} />
            ) : entries.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-brand-light p-12 text-center" role="status">
                    <History className="h-12 w-12 text-brand mx-auto mb-4" aria-hidden="true" />
                    <p className="text-lg font-medium text-brand-dark">{t('auditLog.empty')}</p>
                </div>
            ) : (
                <>
                    <div className={`hidden lg:block ${CARD} overflow-x-auto`}>
                        <table className="w-full text-left border-collapse">
                            <caption className="sr-only">{t('auditLog.title')}</caption>
                            <thead>
                                <tr className="bg-brand-light text-brand-dark text-sm">
                                    <th scope="col" className="px-4 py-3 font-medium">{t('auditLog.columns.time')}</th>
                                    <th scope="col" className="px-4 py-3 font-medium">{t('auditLog.columns.actor')}</th>
                                    <th scope="col" className="px-4 py-3 font-medium">{t('auditLog.columns.action')}</th>
                                    <th scope="col" className="px-4 py-3 font-medium">{t('auditLog.columns.entity')}</th>
                                    <th scope="col" className="px-4 py-3 font-medium">{t('auditLog.columns.details')}</th>
                                    <th scope="col" className="px-4 py-3 font-medium">{t('auditLog.columns.ip')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-light text-sm">
                                {entries.map((entry) => (
                                    <tr key={entry.id} className="align-top">
                                        <td className="px-4 py-3 text-body whitespace-nowrap">{formatDateTime(entry.createdAt, i18n.language)}</td>
                                        <td className="px-4 py-3"><ActorCell actor={entry.actor} /></td>
                                        <td className="px-4 py-3"><ActionBadge action={entry.action} /></td>
                                        <td className="px-4 py-3"><EntityCell entry={entry} /></td>
                                        <td className="px-4 py-3 text-body max-w-xs"><ChangeSummary entry={entry} /></td>
                                        <td className="px-4 py-3 text-body/80 tabular-nums text-xs">{entry.ipAddress || '-'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <ul className="lg:hidden space-y-4" aria-label={t('auditLog.title')}>
                        {entries.map((entry) => (
                            <li key={entry.id} className={`${CARD} p-4`}>
                                <div className="flex items-start justify-between gap-3 mb-3">
                                    <ActionBadge action={entry.action} />
                                    <span className="text-sm text-body/80 text-right">{formatDateTime(entry.createdAt, i18n.language)}</span>
                                </div>
                                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
                                    <dt className="text-brand font-medium">{t('auditLog.columns.actor')}</dt>
                                    <dd><ActorCell actor={entry.actor} /></dd>
                                    <dt className="text-brand font-medium">{t('auditLog.columns.entity')}</dt>
                                    <dd><EntityCell entry={entry} /></dd>
                                    <dt className="text-brand font-medium">{t('auditLog.columns.details')}</dt>
                                    <dd className="text-body"><ChangeSummary entry={entry} /></dd>
                                    <dt className="text-brand font-medium">{t('auditLog.columns.ip')}</dt>
                                    <dd className="text-body/80 tabular-nums text-xs">{entry.ipAddress || '-'}</dd>
                                </dl>
                            </li>
                        ))}
                    </ul>

                    <nav className="mt-6 flex flex-col sm:flex-row items-center justify-between gap-3" aria-label={t('auditLog.pagination.label')}>
                        <p className="text-sm text-body" aria-live="polite">
                            {t('auditLog.pagination.summary', { from: firstShown, to: lastShown, total: pagination.total })}
                        </p>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setPage((current) => Math.max(current - 1, 1))}
                                disabled={pagination.page <= 1}
                                className={BUTTON_SECONDARY}
                                aria-label={t('auditLog.pagination.previous')}
                            >
                                <ChevronLeft size={18} aria-hidden="true" />
                            </button>
                            <span className="text-sm text-body px-2">
                                {t('auditLog.pagination.page', { page: pagination.page, pages: totalPages })}
                            </span>
                            <button
                                type="button"
                                onClick={() => setPage((current) => Math.min(current + 1, totalPages))}
                                disabled={pagination.page >= totalPages}
                                className={BUTTON_SECONDARY}
                                aria-label={t('auditLog.pagination.next')}
                            >
                                <ChevronRight size={18} aria-hidden="true" />
                            </button>
                        </div>
                    </nav>
                </>
            )}
        </DashboardLayout>
    );
};

export default AuditLogPage;
