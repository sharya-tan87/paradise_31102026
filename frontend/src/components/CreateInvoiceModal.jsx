import React, { useEffect, useState } from 'react';
import {
    Search, FileText, Loader2, User, ChevronRight, Receipt, Clock, ArrowLeft, CheckCircle2, CreditCard
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { formatDate } from './clinical/format';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { searchPatients, getTreatments, createInvoice } from '../services/api';
import useProcedures from '../utils/useProcedures';
import { computeInvoiceTotals, formatTHB, getInvoiceAmounts, roundMoney, sumMoney, toAmount, VAT_PERCENT } from '../utils/money';

const RECENT_PATIENTS_KEY = 'recentInvoicePatients';
const MAX_RECENT_PATIENTS = 5;

// Only identifiers needed to re-select a patient are kept in browser storage, never contact details.
const toRecentPatient = ({ hn, firstName, lastName }) => ({ hn, firstName, lastName });

const loadRecentPatients = () => {
    try {
        const stored = JSON.parse(localStorage.getItem(RECENT_PATIENTS_KEY));
        return Array.isArray(stored) ? stored.filter(p => p?.hn).map(toRecentPatient) : [];
    } catch {
        return [];
    }
};

const storeRecentPatients = (patients) => {
    try {
        localStorage.setItem(RECENT_PATIENTS_KEY, JSON.stringify(patients));
    } catch {
        // Storage can be unavailable (private mode, quota); recent patients are only a convenience.
    }
};

/** Validates the discount input and converts it to a baht amount. Returns { amount, error }. */
const parseDiscount = (rawValue, type, subtotal) => {
    if (rawValue === '' || rawValue === null) return { amount: 0, error: null };
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < 0) return { amount: 0, error: 'discountInvalid' };
    if (roundMoney(value) !== value) return { amount: 0, error: 'discountCents' };
    if (type === 'percent') {
        if (value > 100) return { amount: 0, error: 'discountPercentRange' };
        return { amount: roundMoney(subtotal * value / 100), error: null };
    }
    if (value > subtotal) return { amount: 0, error: 'discountExceedsSubtotal' };
    return { amount: value, error: null };
};

const describeTreatment = (treatment, fallback, procedureLabel) =>
    treatment.description || (treatment.procedureCodes?.length ? treatment.procedureCodes.map(procedureLabel).join(', ') : fallback);

const CreateInvoiceWizard = ({ open, onClose, onSuccess, onTakePayment, initialPatient }) => {
    const { t, i18n } = useTranslation();
    const { labelFor: procedureLabel } = useProcedures();

    const [selectedPatient, setSelectedPatient] = useState(initialPatient ?? null);
    const [searchTerm, setSearchTerm] = useState('');
    const [searchState, setSearchState] = useState({ results: [], searched: false, loading: false, error: '' });
    const [recentPatients, setRecentPatients] = useState(loadRecentPatients);

    // Treatments are keyed by patient so a stale response never shows under another patient.
    const [treatmentState, setTreatmentState] = useState({ patientHN: null, items: [], error: '' });
    const [selectedIds, setSelectedIds] = useState([]);

    const [discountInput, setDiscountInput] = useState('');
    const [discountType, setDiscountType] = useState('amount');
    const [addVat, setAddVat] = useState(true);

    const [isSaving, setIsSaving] = useState(false);
    const [submitError, setSubmitError] = useState(null);
    const [created, setCreated] = useState(null); // the invoice the API returned

    const step = selectedPatient ? 2 : 1;
    const isLoadingTreatments = Boolean(selectedPatient) && treatmentState.patientHN !== selectedPatient.hn;

    useEffect(() => {
        if (!selectedPatient) return undefined;
        let cancelled = false;
        getTreatments({ patientHN: selectedPatient.hn, excludeInvoiced: 'true' })
            .then((res) => {
                if (cancelled) return;
                // A treatment already on an invoice carries invoiceId and can never be billed twice.
                const billable = (Array.isArray(res) ? res : []).filter(treatment => !treatment.invoiceId);
                setTreatmentState({ patientHN: selectedPatient.hn, items: billable, error: '' });
                setSelectedIds(billable.map(treatment => treatment.id));
            })
            .catch((error) => {
                if (cancelled) return;
                setTreatmentState({
                    patientHN: selectedPatient.hn,
                    items: [],
                    error: error.message || t('billingPage.createModal.errors.treatmentsFailed')
                });
                setSelectedIds([]);
            });
        return () => {
            cancelled = true;
        };
    }, [selectedPatient, t]);

    const treatments = isLoadingTreatments ? [] : treatmentState.items;
    const selectedItems = treatments.filter(treatment => selectedIds.includes(treatment.id));
    const subtotal = sumMoney(selectedItems.map(treatment => treatment.estimatedCost));
    const discount = parseDiscount(discountInput, discountType, subtotal);
    const totals = computeInvoiceTotals({ subtotal, discount: discount.amount, addVat });
    const canCreate = selectedItems.length > 0 && !discount.error && !isSaving;

    const handleSearch = async (e) => {
        e.preventDefault();
        const term = searchTerm.trim();
        if (!term) return;
        setSearchState(prev => ({ ...prev, loading: true, error: '' }));
        try {
            const res = await searchPatients({ search: term, limit: 10 });
            setSearchState({ results: res?.data || [], searched: true, loading: false, error: '' });
        } catch (error) {
            setSearchState({ results: [], searched: true, loading: false, error: error.message || t('billingPage.createModal.errors.searchFailed') });
        }
    };

    const selectPatient = (patient) => {
        const recent = toRecentPatient(patient);
        const updated = [recent, ...recentPatients.filter(p => p.hn !== recent.hn)].slice(0, MAX_RECENT_PATIENTS);
        setRecentPatients(updated);
        storeRecentPatients(updated);
        setSelectedPatient(patient);
        setSelectedIds([]);
        setSubmitError(null);
    };

    const changePatient = () => {
        setSelectedPatient(null);
        setTreatmentState({ patientHN: null, items: [], error: '' });
        setSelectedIds([]);
        setDiscountInput('');
        setSubmitError(null);
    };

    const toggleTreatment = (id) => {
        setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    };

    const handleCreate = async () => {
        if (!canCreate) return;
        setIsSaving(true);
        setSubmitError(null);
        try {
            const invoice = await createInvoice({
                patientHN: selectedPatient.hn,
                treatmentIds: selectedItems.map(treatment => treatment.id),
                discount: totals.discount,
                vatIncluded: addVat
            });
            // The API answers without the patient include; the payment form and receipt show the name.
            setCreated({ ...invoice, patient: invoice?.patient ?? selectedPatient });
            onSuccess();
        } catch (error) {
            setSubmitError({
                message: error.message || t('billingPage.createModal.errors.createFailed'),
                details: error.details
            });
        } finally {
            setIsSaving(false);
        }
    };

    // Without onTakePayment (or with nothing left to pay) the success screen only offers Close.
    const canTakePayment = Boolean(created?.id && onTakePayment) && getInvoiceAmounts(created).balance > 0;

    const footer = created ? (
        canTakePayment ? (
            <>
                <button type="button" onClick={onClose} className={BUTTON_SECONDARY}>{t('billingPage.close')}</button>
                <button type="button" onClick={() => onTakePayment(created)} className={BUTTON_PRIMARY} autoFocus>
                    <CreditCard size={18} aria-hidden="true" />
                    {t('billingPage.actions.takePayment')}
                </button>
            </>
        ) : (
            <button type="button" onClick={onClose} className={BUTTON_PRIMARY}>{t('billingPage.close')}</button>
        )
    ) : (
        <>
            {step === 2 && !initialPatient && (
                <button type="button" onClick={changePatient} className={`${BUTTON_SECONDARY} mr-auto`}>
                    <ArrowLeft size={18} aria-hidden="true" />
                    {t('billingPage.createModal.back')}
                </button>
            )}
            <button type="button" onClick={onClose} className={BUTTON_SECONDARY}>{t('billingPage.cancel')}</button>
            {step === 2 && (
                <button type="button" onClick={handleCreate} disabled={!canCreate} className={BUTTON_PRIMARY}>
                    {isSaving ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Receipt size={18} aria-hidden="true" />}
                    {isSaving ? t('billingPage.createModal.creating') : t('billingPage.createModal.create')}
                </button>
            )}
        </>
    );

    const renderPatientButton = (patient, subtitle) => (
        <button
            type="button"
            onClick={() => selectPatient(patient)}
            className="w-full min-h-[44px] p-4 flex justify-between items-center gap-3 text-left bg-white hover:bg-brand-light/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand transition-colors"
        >
            <span className="flex items-center gap-3 min-w-0">
                <span className="bg-brand-light p-2 rounded-full shrink-0">
                    <User className="text-brand" size={20} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                    <span className="block font-medium text-brand-dark truncate">{patient.firstName} {patient.lastName}</span>
                    <span className="block text-sm text-body tabular-nums">{subtitle}</span>
                </span>
            </span>
            <ChevronRight className="text-brand shrink-0" size={20} aria-hidden="true" />
        </button>
    );

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="xl"
            title={t('billingPage.createModal.title')}
            error={submitError}
            footer={footer}
        >
            {created ? (
                <div className="text-center py-12" role="status">
                    <CheckCircle2 className="text-status-success mx-auto mb-4" size={48} aria-hidden="true" />
                    <p className="text-2xl font-medium tracking-tight text-brand-dark mb-2">{t('billingPage.createModal.successTitle')}</p>
                    <p className="text-body">{t('billingPage.createModal.successDesc', { total: formatTHB(created.totalAmount ?? totals.totalAmount) })}</p>
                </div>
            ) : (
                <>
                    <p className="text-sm font-medium text-brand mb-4">
                        {t('billingPage.createModal.stepOf', { step, total: 2 })} · {step === 1 ? t('billingPage.createModal.step1Title') : t('billingPage.createModal.step2Title')}
                    </p>

                    {step === 1 && (
                        <div className="space-y-5">
                            <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2" role="search">
                                <div className="flex-grow">
                                    <label htmlFor="invoice-patient-search" className="sr-only">{t('billingPage.createModal.searchPlaceholder')}</label>
                                    <div className="relative">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand" size={20} aria-hidden="true" />
                                        <input
                                            id="invoice-patient-search"
                                            type="search"
                                            placeholder={t('billingPage.createModal.searchPlaceholder')}
                                            value={searchTerm}
                                            onChange={e => setSearchTerm(e.target.value)}
                                            className={`${INPUT} pl-10`}
                                            autoFocus
                                        />
                                    </div>
                                </div>
                                <button type="submit" disabled={searchState.loading || !searchTerm.trim()} className={BUTTON_PRIMARY}>
                                    {searchState.loading ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Search size={18} aria-hidden="true" />}
                                    {t('billingPage.createModal.searchBtn')}
                                </button>
                            </form>

                            {searchState.error && <p role="alert" className={FIELD_ERROR}>{searchState.error}</p>}

                            {searchState.searched && !searchState.error && (
                                searchState.results.length > 0 ? (
                                    <section aria-labelledby="invoice-search-results">
                                        <h3 id="invoice-search-results" className="text-sm font-medium text-brand-dark mb-2">{t('billingPage.createModal.searchResults')}</h3>
                                        <ul className="border border-brand-light rounded-xl overflow-hidden divide-y divide-brand-light max-h-64 overflow-y-auto">
                                            {searchState.results.map(p => (
                                                <li key={p.hn}>{renderPatientButton(p, `HN: ${p.hn}`)}</li>
                                            ))}
                                        </ul>
                                    </section>
                                ) : (
                                    <p className="text-body">{t('billingPage.createModal.noResults')}</p>
                                )
                            )}

                            {!searchState.searched && recentPatients.length > 0 && (
                                <section aria-labelledby="invoice-recent-patients">
                                    <h3 id="invoice-recent-patients" className="flex items-center gap-2 text-sm font-medium text-brand-dark mb-2">
                                        <Clock size={16} className="text-brand" aria-hidden="true" />
                                        {t('billingPage.createModal.recentPatients')}
                                    </h3>
                                    <ul className="border border-brand-light rounded-xl overflow-hidden divide-y divide-brand-light">
                                        {recentPatients.map(p => (
                                            <li key={p.hn}>{renderPatientButton(p, `HN: ${p.hn}`)}</li>
                                        ))}
                                    </ul>
                                </section>
                            )}

                            {!searchState.searched && recentPatients.length === 0 && (
                                <div className="text-center py-12 text-body">
                                    <Search className="h-12 w-12 mx-auto mb-4 text-brand" aria-hidden="true" />
                                    <p>{t('billingPage.createModal.searchHint')}</p>
                                </div>
                            )}
                        </div>
                    )}

                    {step === 2 && (
                        <div className="space-y-5">
                            <div className="p-4 rounded-xl border border-brand-light flex items-center gap-3">
                                <span className="bg-brand-light p-2 rounded-full">
                                    <User className="text-brand" size={20} aria-hidden="true" />
                                </span>
                                <div>
                                    <p className="font-medium text-brand-dark">{selectedPatient.firstName} {selectedPatient.lastName}</p>
                                    <p className="text-sm text-body tabular-nums">HN: {selectedPatient.hn}</p>
                                </div>
                            </div>

                            {isLoadingTreatments ? (
                                <div className="flex flex-col items-center justify-center py-12" role="status">
                                    <Loader2 className="animate-spin text-brand mb-3" size={40} aria-hidden="true" />
                                    <p className="text-body">{t('billingPage.createModal.loadingTreatments')}</p>
                                </div>
                            ) : treatmentState.error ? (
                                <p role="alert" className={FIELD_ERROR}>{treatmentState.error}</p>
                            ) : treatments.length === 0 ? (
                                <div className="text-center py-12 rounded-xl border border-dashed border-brand-light">
                                    <FileText className="h-12 w-12 mx-auto mb-4 text-brand" aria-hidden="true" />
                                    <p className="text-lg font-medium text-brand-dark">{t('billingPage.createModal.noTreatments')}</p>
                                    <p className="text-sm text-body mt-1">{t('billingPage.createModal.noTreatmentsDesc')}</p>
                                </div>
                            ) : (
                                <section aria-labelledby="invoice-treatments-heading">
                                    <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                                        <h3 id="invoice-treatments-heading" className="font-medium text-brand-dark flex items-center gap-2">
                                            <FileText size={18} className="text-brand" aria-hidden="true" />
                                            {t('billingPage.createModal.selectTreatments')}
                                            <span className="text-sm text-body font-normal">({selectedItems.length}/{treatments.length})</span>
                                        </h3>
                                        <div className="flex items-center gap-1">
                                            <button type="button" onClick={() => setSelectedIds(treatments.map(tr => tr.id))} className={`${BUTTON_SECONDARY} text-sm px-3`}>
                                                {t('billingPage.createModal.selectAll')}
                                            </button>
                                            <button type="button" onClick={() => setSelectedIds([])} className={`${BUTTON_SECONDARY} text-sm px-3`}>
                                                {t('billingPage.createModal.deselectAll')}
                                            </button>
                                        </div>
                                    </div>
                                    <ul className="border border-brand-light rounded-xl overflow-hidden divide-y divide-brand-light max-h-[300px] overflow-y-auto">
                                        {treatments.map(treatment => {
                                            const isSelected = selectedIds.includes(treatment.id);
                                            return (
                                                <li key={treatment.id}>
                                                    <label className={`flex items-center justify-between gap-4 p-4 cursor-pointer transition-colors ${isSelected ? 'bg-brand-light/40' : 'bg-white hover:bg-brand-light/20'}`}>
                                                        <span className="flex items-center gap-4 min-w-0">
                                                            <input
                                                                type="checkbox"
                                                                checked={isSelected}
                                                                onChange={() => toggleTreatment(treatment.id)}
                                                                className="h-5 w-5 shrink-0 rounded border-brand-light text-brand focus:ring-brand"
                                                            />
                                                            <span className="min-w-0">
                                                                <span className="block font-medium text-body">{describeTreatment(treatment, t('billingPage.createModal.treatmentFallback'), procedureLabel)}</span>
                                                                <span className="flex items-center gap-2 text-sm text-body/80 mt-0.5">
                                                                    <Clock size={14} className="text-brand" aria-hidden="true" />
                                                                    {formatDate(treatment.treatmentDate, i18n.language)}
                                                                    <span>· {t(`billingPage.createModal.treatmentStatus.${treatment.status}`, { defaultValue: treatment.status })}</span>
                                                                </span>
                                                            </span>
                                                        </span>
                                                        <span className="tabular-nums font-medium text-brand-dark shrink-0">{formatTHB(toAmount(treatment.estimatedCost))}</span>
                                                    </label>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </section>
                            )}

                            {treatments.length > 0 && (
                                <div className="p-5 rounded-xl border border-brand-light space-y-4 text-body">
                                    <div className="flex justify-between items-center">
                                        <span>{t('billingPage.createModal.subtotal')}</span>
                                        <span className="tabular-nums font-medium">{formatTHB(totals.subtotal)}</span>
                                    </div>

                                    <div>
                                        <div className="flex flex-wrap justify-between items-center gap-3">
                                            <label htmlFor="invoice-discount" className={`${LABEL} mb-0`}>{t('billingPage.createModal.discount')}</label>
                                            <div className="flex items-center gap-2">
                                                <div className="flex border border-brand-light rounded-lg overflow-hidden" role="group" aria-label={t('billingPage.createModal.discountType')}>
                                                    {[
                                                        { value: 'amount', label: '฿', aria: t('billingPage.createModal.discountAmount') },
                                                        { value: 'percent', label: '%', aria: t('billingPage.createModal.discountPercent') }
                                                    ].map(option => (
                                                        <button
                                                            key={option.value}
                                                            type="button"
                                                            onClick={() => setDiscountType(option.value)}
                                                            aria-pressed={discountType === option.value}
                                                            aria-label={option.aria}
                                                            className={`min-h-[44px] min-w-[44px] px-3 font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${discountType === option.value ? 'bg-brand text-white' : 'bg-white text-brand-dark hover:bg-brand-light'}`}
                                                        >
                                                            {option.label}
                                                        </button>
                                                    ))}
                                                </div>
                                                <input
                                                    id="invoice-discount"
                                                    type="number"
                                                    inputMode="decimal"
                                                    min="0"
                                                    max={discountType === 'percent' ? 100 : totals.subtotal}
                                                    step="0.01"
                                                    value={discountInput}
                                                    onChange={(e) => setDiscountInput(e.target.value)}
                                                    placeholder="0"
                                                    aria-invalid={Boolean(discount.error)}
                                                    aria-describedby={discount.error ? 'invoice-discount-error' : undefined}
                                                    className={`${INPUT} w-32 text-right tabular-nums ${discount.error ? INPUT_INVALID : ''}`}
                                                />
                                            </div>
                                        </div>
                                        {discount.error && (
                                            <p id="invoice-discount-error" className={`${FIELD_ERROR} text-right`}>
                                                {t(`billingPage.createModal.errors.${discount.error}`, { max: formatTHB(totals.subtotal) })}
                                            </p>
                                        )}
                                        {!discount.error && totals.discount > 0 && (
                                            <p className="text-sm text-right mt-1 tabular-nums">-{formatTHB(totals.discount)}</p>
                                        )}
                                    </div>

                                    <div className="flex justify-between items-center gap-3">
                                        <label className="flex items-center gap-3 cursor-pointer select-none min-h-[44px]">
                                            <input
                                                type="checkbox"
                                                checked={addVat}
                                                onChange={(e) => setAddVat(e.target.checked)}
                                                className="h-5 w-5 rounded border-brand-light text-brand focus:ring-brand"
                                            />
                                            <span>{t('billingPage.createModal.addVat', { rate: VAT_PERCENT })}</span>
                                        </label>
                                        <span className="tabular-nums">+{formatTHB(totals.taxAmount)}</span>
                                    </div>

                                    <div className="flex justify-between items-center pt-4 border-t-2 border-brand-light">
                                        <span className="text-xl font-medium text-brand-dark">{t('billingPage.createModal.total')}</span>
                                        <span className="tabular-nums text-3xl font-semibold tracking-tight text-brand-dark">{formatTHB(totals.totalAmount)}</span>
                                    </div>

                                    {selectedItems.length === 0 && (
                                        <p className={FIELD_ERROR}>{t('billingPage.createModal.errorSelect')}</p>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}
        </Modal>
    );
};

/**
 * The dialog stays mounted and only toggles `open`: mounting a Headless UI Dialog inside the click
 * that opens it registers its outside-click listener in time to close it again immediately.
 * Every close remounts the wizard (new key) while hidden, so the next opening starts clean.
 */
const CreateInvoiceModal = ({ isOpen, onClose, onSuccess, onTakePayment, initialPatient }) => {
    const [session, setSession] = useState(0);
    const [wasOpen, setWasOpen] = useState(isOpen);
    if (isOpen !== wasOpen) {
        setWasOpen(isOpen);
        if (!isOpen) setSession(prev => prev + 1);
    }
    return (
        <CreateInvoiceWizard
            key={session}
            open={isOpen}
            onClose={onClose}
            onSuccess={onSuccess}
            onTakePayment={onTakePayment}
            initialPatient={initialPatient}
        />
    );
};

export default CreateInvoiceModal;
