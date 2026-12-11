import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
    DollarSign, Plus, Search, FileText, Eye, CreditCard, Loader2, Receipt, AlertCircle
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import CreateInvoiceModal from '../components/CreateInvoiceModal';
import ViewInvoiceModal from '../components/ViewInvoiceModal';
import RecordPaymentModal from '../components/RecordPaymentModal';
import ViewReceiptModal from '../components/ViewReceiptModal';
import StatusBadge from '../components/StatusBadge';
import ErrorNotice from '../components/ui/ErrorNotice';
import { formatDate } from '../components/clinical/format';
import { getInvoices, getInvoice } from '../services/api';
import { formatTHB, getInvoiceAmounts, sumMoney } from '../utils/money';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ICON_BUTTON, INPUT, LABEL, CARD } from '../components/ui/styles';

const EMPTY_FILTERS = { search: '', status: 'all', startDate: '', endDate: '' };

const BillingPage = () => {
    const { t, i18n } = useTranslation();
    const location = useLocation();
    const navigate = useNavigate();

    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
    const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
    const [filterError, setFilterError] = useState('');

    // Opened from another page (e.g. treatment charting) with a patient pre-selected.
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(() => Boolean(location.state?.autoOpen));
    const [preSelectedPatient, setPreSelectedPatient] = useState(() => location.state?.patient ?? null);
    const [activeModal, setActiveModal] = useState(null); // 'view' | 'payment' | 'receipt'
    const [selectedInvoice, setSelectedInvoice] = useState(null);
    const [receiptPaymentId, setReceiptPaymentId] = useState(null); // null = latest payment
    const [actionError, setActionError] = useState('');
    // The row action whose invoice is loading ({ invoiceId, key }); other row actions wait for it.
    const [pendingAction, setPendingAction] = useState(null);

    // Consume the one-shot navigation state so a page refresh does not re-open the create modal.
    useEffect(() => {
        if (location.state?.autoOpen) {
            navigate(location.pathname, { replace: true, state: null });
        }
    }, [location.state, location.pathname, navigate]);

    const fetchInvoices = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const params = {};
            if (appliedFilters.status !== 'all') params.status = appliedFilters.status;
            if (appliedFilters.search.trim()) params.search = appliedFilters.search.trim();
            if (appliedFilters.startDate) params.startDate = appliedFilters.startDate;
            if (appliedFilters.endDate) params.endDate = appliedFilters.endDate;
            const res = await getInvoices(params);
            setInvoices(Array.isArray(res) ? res : []);
        } catch (error) {
            setInvoices([]);
            setLoadError(error.message || t('billingPage.errors.loadFailed'));
        } finally {
            setLoading(false);
        }
    }, [appliedFilters, t]);

    useEffect(() => {
        fetchInvoices();
    }, [fetchInvoices]);

    const updateDraft = (field) => (e) => setDraftFilters(prev => ({ ...prev, [field]: e.target.value }));

    const applyFilters = (e) => {
        e.preventDefault();
        if (draftFilters.startDate && draftFilters.endDate && draftFilters.startDate > draftFilters.endDate) {
            setFilterError(t('billingPage.errors.dateRange'));
            return;
        }
        setFilterError('');
        setAppliedFilters({ ...draftFilters });
    };

    const openInvoiceModal = async (invoice, modal, key) => {
        if (pendingAction) return;
        setActionError('');
        setPendingAction({ invoiceId: invoice.id, key });
        try {
            const fullInvoice = await getInvoice(invoice.invoiceNumber);
            setSelectedInvoice(fullInvoice);
            setReceiptPaymentId(null);
            setActiveModal(modal);
        } catch (error) {
            setActionError(error.message || t('billingPage.errors.invoiceLoadFailed'));
        } finally {
            setPendingAction(null);
        }
    };

    const closeInvoiceModal = () => setActiveModal(null);

    const showReceipt = (paymentId) => {
        setReceiptPaymentId(paymentId);
        setActiveModal('receipt');
    };

    // After a payment the API returns the updated invoice (without the patient include) and the new
    // ledger row: merge it into the invoice already loaded and show that payment's receipt.
    const handlePaymentRecorded = (updatedInvoice) => {
        setSelectedInvoice(prev => ({ ...prev, ...updatedInvoice }));
        showReceipt(updatedInvoice.payment?.id ?? null);
        fetchInvoices();
    };

    const closeCreateModal = () => {
        setIsCreateModalOpen(false);
        setPreSelectedPatient(null);
    };

    // Invoice created -> payment: the payment dialog replaces the create dialog (never stacked).
    // The new invoice has no payments yet, so it needs no reload before taking one.
    const takePaymentForNewInvoice = (invoice) => {
        closeCreateModal();
        setSelectedInvoice(invoice);
        setReceiptPaymentId(null);
        setActiveModal('payment');
    };

    const amountsById = Object.fromEntries(invoices.map(inv => [inv.id, getInvoiceAmounts(inv)]));
    const totalOutstanding = sumMoney(invoices.map(inv => amountsById[inv.id].balance));
    const totalCollected = sumMoney(invoices.map(inv => amountsById[inv.id].amountPaid));

    const renderStatusBadge = (status) => <StatusBadge type="invoice" status={status} />;

    const renderActions = (invoice, variant) => {
        const { amountPaid, balance } = amountsById[invoice.id];
        const actions = [
            amountPaid > 0 && { key: 'receipt', icon: <Receipt size={20} aria-hidden="true" />, label: t('billingPage.actions.receipt'), modal: 'receipt' },
            { key: 'view', icon: <Eye size={20} aria-hidden="true" />, label: t('billingPage.actions.view'), modal: 'view' },
            balance > 0 && { key: 'pay', icon: <CreditCard size={20} aria-hidden="true" />, label: t('billingPage.actions.pay'), modal: 'payment' }
        ].filter(Boolean);

        return actions.map(({ key, icon, label, modal }) => {
            const isBusy = pendingAction?.invoiceId === invoice.id && pendingAction.key === key;
            const busyIcon = <Loader2 size={20} className="animate-spin" aria-hidden="true" />;
            const shared = {
                type: 'button',
                onClick: () => openInvoiceModal(invoice, modal, key),
                disabled: Boolean(pendingAction),
                'aria-busy': isBusy || undefined
            };
            return variant === 'icon' ? (
                <button
                    key={key}
                    {...shared}
                    className={ICON_BUTTON}
                    aria-label={`${label} ${invoice.invoiceNumber}`}
                    title={label}
                >
                    {isBusy ? busyIcon : icon}
                </button>
            ) : (
                <button key={key} {...shared} className={`${BUTTON_SECONDARY} text-sm px-3`}>
                    {isBusy && busyIcon}
                    {label}
                </button>
            );
        });
    };

    return (
        <DashboardLayout title={t('billingPage.title')}>
            <div className="flex flex-col h-full">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-semibold leading-[1.4] text-brand-dark flex items-center gap-3">
                            <DollarSign className="text-brand" aria-hidden="true" />
                            {t('billingPage.title')}
                        </h1>
                        <p className="text-body mt-1">{t('billingPage.subtitle')}</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsCreateModalOpen(true)}
                        className={BUTTON_PRIMARY}
                    >
                        <Plus size={20} aria-hidden="true" />
                        {t('billingPage.createInvoice')}
                    </button>
                </div>

                {/* Summary */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                    <div className={`${CARD} p-6`}>
                        <p className="text-body text-sm">{t('billingPage.totalInvoices')}</p>
                        <p className="text-3xl font-semibold tracking-tight text-brand-dark">{invoices.length}</p>
                    </div>
                    <div className={`${CARD} p-6`}>
                        <p className="text-body text-sm">{t('billingPage.outstandingAmount')}</p>
                        <p className="text-3xl font-semibold tracking-tight text-brand-dark">{formatTHB(totalOutstanding)}</p>
                    </div>
                    <div className={`${CARD} p-6`}>
                        <p className="text-body text-sm">{t('billingPage.collected')}</p>
                        <p className="text-3xl font-semibold tracking-tight text-brand">{formatTHB(totalCollected)}</p>
                    </div>
                </div>

                {/* Filters */}
                <form onSubmit={applyFilters} className={`${CARD} p-4 mb-6`} noValidate>
                    <div className="flex flex-col lg:flex-row gap-4 lg:items-end">
                        <div className="flex-grow">
                            <label htmlFor="billing-search" className={LABEL}>{t('billingPage.filters.search')}</label>
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand h-5 w-5" aria-hidden="true" />
                                <input
                                    id="billing-search"
                                    type="search"
                                    placeholder={t('billingPage.searchPlaceholder')}
                                    value={draftFilters.search}
                                    onChange={updateDraft('search')}
                                    className={`${INPUT} pl-10`}
                                />
                            </div>
                        </div>
                        <div>
                            <label htmlFor="billing-status" className={LABEL}>{t('billingPage.filters.status')}</label>
                            <select id="billing-status" value={draftFilters.status} onChange={updateDraft('status')} className={INPUT}>
                                <option value="all">{t('billingPage.status.all')}</option>
                                <option value="unpaid">{t('billingPage.status.unpaid')}</option>
                                <option value="partially-paid">{t('billingPage.status.partially-paid')}</option>
                                <option value="paid">{t('billingPage.status.paid')}</option>
                            </select>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label htmlFor="billing-start" className={LABEL}>{t('billingPage.filters.startDate')}</label>
                                <input id="billing-start" type="date" value={draftFilters.startDate} onChange={updateDraft('startDate')} className={INPUT} />
                            </div>
                            <div>
                                <label htmlFor="billing-end" className={LABEL}>{t('billingPage.filters.endDate')}</label>
                                <input id="billing-end" type="date" value={draftFilters.endDate} min={draftFilters.startDate || undefined} onChange={updateDraft('endDate')} className={INPUT} />
                            </div>
                        </div>
                        <button type="submit" className={BUTTON_PRIMARY}>
                            {t('billingPage.apply')}
                        </button>
                    </div>
                    {filterError && (
                        <p role="alert" className="mt-3 text-sm text-status-danger flex items-center gap-2">
                            <AlertCircle size={16} aria-hidden="true" />
                            {filterError}
                        </p>
                    )}
                </form>

                <ErrorNotice error={actionError} onDismiss={() => setActionError('')} />

                {loading ? (
                    <div className="flex justify-center py-20" role="status" aria-label={t('billingPage.loading')}>
                        <Loader2 className="h-10 w-10 text-brand animate-spin" aria-hidden="true" />
                    </div>
                ) : loadError ? (
                    <ErrorNotice error={loadError} onRetry={fetchInvoices} />
                ) : invoices.length === 0 ? (
                    <div className="bg-white rounded-xl border border-dashed border-brand-light p-12 text-center">
                        <FileText className="h-12 w-12 text-brand mx-auto mb-4" aria-hidden="true" />
                        <h2 className="text-lg font-semibold leading-[1.4] text-brand-dark">{t('billingPage.noInvoices')}</h2>
                        <p className="text-body mt-1">{t('billingPage.noInvoicesDesc')}</p>
                    </div>
                ) : (
                    <>
                        {/* Desktop table */}
                        <div className="hidden lg:block bg-white rounded-xl shadow-soft border border-brand-light overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-brand-light text-brand-dark text-sm">
                                        <th scope="col" className="px-4 py-4 font-medium">{t('billingPage.table.invoiceNo')}</th>
                                        <th scope="col" className="px-4 py-4 font-medium">{t('billingPage.table.patient')}</th>
                                        <th scope="col" className="px-4 py-4 font-medium">{t('billingPage.table.date')}</th>
                                        <th scope="col" className="px-4 py-4 font-medium text-right">{t('billingPage.table.amount')}</th>
                                        <th scope="col" className="px-4 py-4 font-medium text-right">{t('billingPage.table.paid')}</th>
                                        <th scope="col" className="px-4 py-4 font-medium text-right">{t('billingPage.table.balance')}</th>
                                        <th scope="col" className="px-4 py-4 font-medium">{t('billingPage.table.status')}</th>
                                        <th scope="col" className="px-4 py-4 font-medium text-right">{t('billingPage.table.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-brand-light">
                                    {invoices.map((invoice) => {
                                        const { totalAmount, amountPaid, balance } = amountsById[invoice.id];
                                        return (
                                            <tr key={invoice.id} className="hover:bg-brand-light/30 transition-colors">
                                                <td className="px-4 py-4">
                                                    <span className="tabular-nums whitespace-nowrap text-sm text-brand-dark font-medium">{invoice.invoiceNumber}</span>
                                                </td>
                                                <td className="px-4 py-4">
                                                    <div className="font-medium text-body">{invoice.patient?.firstName} {invoice.patient?.lastName}</div>
                                                    <div className="text-sm text-body/80">{invoice.patientHN}</div>
                                                </td>
                                                <td className="px-4 py-4 text-sm text-body">{formatDate(invoice.invoiceDate, i18n.language)}</td>
                                                <td className="px-4 py-4 text-right tabular-nums whitespace-nowrap text-body">{formatTHB(totalAmount)}</td>
                                                <td className="px-4 py-4 text-right tabular-nums whitespace-nowrap text-body">{formatTHB(amountPaid)}</td>
                                                <td className="px-4 py-4 text-right tabular-nums whitespace-nowrap font-medium text-brand-dark">{formatTHB(balance)}</td>
                                                <td className="px-4 py-4">{renderStatusBadge(invoice.paymentStatus)}</td>
                                                <td className="px-4 py-4">
                                                    <div className="flex items-center justify-end gap-1">{renderActions(invoice, 'icon')}</div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile cards */}
                        <ul className="lg:hidden space-y-4">
                            {invoices.map((invoice) => {
                                const { totalAmount, amountPaid, balance } = amountsById[invoice.id];
                                return (
                                    <li key={invoice.id} className="bg-white p-5 rounded-xl shadow-soft border border-brand-light">
                                        <div className="flex justify-between items-start gap-3 mb-3">
                                            <div>
                                                <span className="tabular-nums whitespace-nowrap text-sm font-medium text-brand-dark">{invoice.invoiceNumber}</span>
                                                <h2 className="font-medium text-brand-dark mt-1">{invoice.patient?.firstName} {invoice.patient?.lastName}</h2>
                                                <p className="text-sm text-body">{formatDate(invoice.invoiceDate, i18n.language)}</p>
                                            </div>
                                            {renderStatusBadge(invoice.paymentStatus)}
                                        </div>
                                        <dl className="grid grid-cols-3 gap-2 py-3 border-t border-brand-light text-sm">
                                            <div>
                                                <dt className="text-body/80">{t('billingPage.table.amount')}</dt>
                                                <dd className="tabular-nums whitespace-nowrap text-body">{formatTHB(totalAmount)}</dd>
                                            </div>
                                            <div>
                                                <dt className="text-body/80">{t('billingPage.table.paid')}</dt>
                                                <dd className="tabular-nums whitespace-nowrap text-body">{formatTHB(amountPaid)}</dd>
                                            </div>
                                            <div>
                                                <dt className="text-body/80">{t('billingPage.table.balance')}</dt>
                                                <dd className="tabular-nums whitespace-nowrap font-medium text-brand-dark">{formatTHB(balance)}</dd>
                                            </div>
                                        </dl>
                                        <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-brand-light">
                                            {renderActions(invoice, 'text')}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                )}

                <CreateInvoiceModal
                    isOpen={isCreateModalOpen}
                    onClose={closeCreateModal}
                    onSuccess={fetchInvoices}
                    onTakePayment={takePaymentForNewInvoice}
                    initialPatient={preSelectedPatient}
                />
                <ViewInvoiceModal
                    isOpen={activeModal === 'view'}
                    onClose={closeInvoiceModal}
                    invoice={selectedInvoice}
                    onViewReceipt={showReceipt}
                    onTakePayment={() => setActiveModal('payment')}
                />
                <ViewReceiptModal
                    isOpen={activeModal === 'receipt'}
                    onClose={closeInvoiceModal}
                    invoice={selectedInvoice}
                    paymentId={receiptPaymentId}
                />
                <RecordPaymentModal
                    isOpen={activeModal === 'payment'}
                    onClose={closeInvoiceModal}
                    invoice={selectedInvoice}
                    onSuccess={handlePaymentRecorded}
                />
            </div>
        </DashboardLayout>
    );
};

export default BillingPage;
