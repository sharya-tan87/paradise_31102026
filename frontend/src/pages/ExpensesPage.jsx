import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    DollarSign, Package, Plus, Search, Loader2, Trash2, Edit, AlertCircle, AlertTriangle, CheckCircle,
    ArrowDownToLine, ArrowUpFromLine, History, Receipt
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import ExpenseFormModal from '../components/ExpenseFormModal';
import InventoryFormModal from '../components/InventoryFormModal';
import StockMovementModal from '../components/StockMovementModal';
import StockHistoryModal from '../components/StockHistoryModal';
import Modal from '../components/ui/Modal';
import ErrorNotice from '../components/ui/ErrorNotice';
import { formatDate as formatDateOnly } from '../components/clinical/format';
import {
    BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, FIELD_ERROR, ICON_BUTTON, INPUT, LABEL
} from '../components/ui/styles';
import {
    getExpenses, createExpense, updateExpense, deleteExpense,
    getInventory, createInventoryItem, updateInventoryItem, deleteInventoryItem
} from '../services/api';
import { formatTHB, sumMoney } from '../utils/money';

// Must match the Expense.category ENUM on the server.
const CATEGORIES = ['Salaries', 'Supplies', 'Utilities', 'Rent', 'Equipment', 'Marketing', 'Other'];

const CLOSED_MODAL = { open: false, data: null };
const TABS = ['expenses', 'inventory'];

const toError = (error, fallback) => ({ message: error.message || fallback, details: error.details });

const isLowStock = (item) => item.quantity <= item.reorderLevel;

// Compact labelled action used for Stock in / Stock out (min 44px touch target)
const STOCK_BUTTON =
    'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-brand-light bg-white ' +
    'text-sm font-medium text-brand-dark transition-colors hover:bg-brand-light focus:outline-none ' +
    'focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed';

// ARIA tabs pattern: only the selected tab is in the Tab order; arrow keys move between tabs
const TabButton = ({ id, active, onClick, icon, children, controls }) => (
    <button
        type="button"
        role="tab"
        id={id}
        aria-selected={active}
        aria-controls={controls}
        tabIndex={active ? 0 : -1}
        onClick={onClick}
        className={`min-h-[44px] pb-3 px-4 font-medium border-b-2 flex items-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${active
            ? 'border-brand text-brand-dark'
            : 'border-transparent text-body hover:text-brand-dark'
            }`}
    >
        {icon}
        {children}
    </button>
);

const ExpensesPage = () => {
    const { t, i18n } = useTranslation();
    // The tab lives in the URL (?tab=inventory) so it can be linked to and bookmarked.
    const [searchParams, setSearchParams] = useSearchParams();
    const activeTab = TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : TABS[0];
    const setActiveTab = useCallback((tab) => {
        setSearchParams((previous) => {
            const next = new URLSearchParams(previous);
            if (tab === TABS[0]) next.delete('tab');
            else next.set('tab', tab);
            return next;
        }, { replace: true });
    }, [setSearchParams]);
    const [notice, setNotice] = useState('');

    const [expenses, setExpenses] = useState([]);
    const [expensesLoading, setExpensesLoading] = useState(true);
    const [expensesError, setExpensesError] = useState('');
    const [expenseFilters, setExpenseFilters] = useState({ category: '', startDate: '', endDate: '' });

    const [inventory, setInventory] = useState([]);
    const [inventoryLoading, setInventoryLoading] = useState(true);
    const [inventoryError, setInventoryError] = useState('');
    const [inventorySearch, setInventorySearch] = useState('');
    const [lowStockFilter, setLowStockFilter] = useState(false);

    const [expenseModal, setExpenseModal] = useState(CLOSED_MODAL);
    const [inventoryModal, setInventoryModal] = useState(CLOSED_MODAL);
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);
    const [stockMovement, setStockMovement] = useState({ item: null, type: null }); // type: 'in' | 'out' | 'adjust'
    const [historyItem, setHistoryItem] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null); // { kind: 'expense' | 'inventory', item }
    const [deleteError, setDeleteError] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const isDateRangeInvalid = Boolean(expenseFilters.startDate && expenseFilters.endDate && expenseFilters.startDate > expenseFilters.endDate);

    const fetchExpenses = useCallback(async () => {
        if (isDateRangeInvalid) return;
        setExpensesLoading(true);
        setExpensesError('');
        try {
            const params = {};
            if (expenseFilters.category) params.category = expenseFilters.category;
            if (expenseFilters.startDate) params.startDate = expenseFilters.startDate;
            if (expenseFilters.endDate) params.endDate = expenseFilters.endDate;
            const res = await getExpenses(params);
            setExpenses(Array.isArray(res) ? res : []);
        } catch (error) {
            setExpenses([]);
            setExpensesError(error.message || t('expenseInventory.errors.loadExpenses'));
        } finally {
            setExpensesLoading(false);
        }
    }, [expenseFilters, isDateRangeInvalid, t]);

    const fetchInventory = useCallback(async () => {
        setInventoryLoading(true);
        setInventoryError('');
        try {
            const res = await getInventory(lowStockFilter ? { lowStock: 'true' } : {});
            setInventory(Array.isArray(res) ? res : []);
        } catch (error) {
            setInventory([]);
            setInventoryError(error.message || t('expenseInventory.errors.loadInventory'));
        } finally {
            setInventoryLoading(false);
        }
    }, [lowStockFilter, t]);

    useEffect(() => {
        if (activeTab === 'expenses') {
            fetchExpenses();
        } else {
            fetchInventory();
        }
    }, [activeTab, fetchExpenses, fetchInventory]);

    useEffect(() => {
        if (!notice) return undefined;
        const timer = setTimeout(() => setNotice(''), 5000);
        return () => clearTimeout(timer);
    }, [notice]);

    const searchLower = inventorySearch.trim().toLowerCase();
    // The low-stock filter is also applied here so an item that a stock-in lifts above its reorder
    // level leaves the filtered list at once, without reloading.
    const visibleInventory = inventory.filter(item => (!lowStockFilter || isLowStock(item))
        && (!searchLower || item.itemName.toLowerCase().includes(searchLower)));
    const totalExpenses = sumMoney(expenses.map(item => item.amount));

    const formatDate = (value) => formatDateOnly(value, i18n.language);

    const handleTabKeyDown = (e) => {
        const index = TABS.indexOf(activeTab);
        const nextIndex = {
            ArrowRight: (index + 1) % TABS.length,
            ArrowLeft: (index - 1 + TABS.length) % TABS.length,
            Home: 0,
            End: TABS.length - 1
        }[e.key];
        if (nextIndex === undefined) return;
        e.preventDefault();
        setActiveTab(TABS[nextIndex]);
        document.getElementById(`${TABS[nextIndex]}-tab`)?.focus();
    };

    const updateFilter = (field) => (e) => setExpenseFilters(prev => ({ ...prev, [field]: e.target.value }));

    const openExpenseModal = (data = null) => {
        setSaveError(null);
        setExpenseModal({ open: true, data });
    };

    const openInventoryModal = (data = null) => {
        setSaveError(null);
        setInventoryModal({ open: true, data });
    };

    const handleSaveExpense = async (data) => {
        setIsSaving(true);
        setSaveError(null);
        try {
            if (expenseModal.data?.id) {
                await updateExpense(expenseModal.data.id, data);
                setNotice(t('expenseInventory.messages.expenseUpdated'));
            } else {
                await createExpense(data);
                setNotice(t('expenseInventory.messages.expenseAdded'));
            }
            setExpenseModal(CLOSED_MODAL);
            fetchExpenses();
        } catch (error) {
            setSaveError(toError(error, t('expenseInventory.errors.saveExpense')));
        } finally {
            setIsSaving(false);
        }
    };

    const handleSaveInventory = async (data) => {
        setIsSaving(true);
        setSaveError(null);
        try {
            if (inventoryModal.data?.id) {
                await updateInventoryItem(inventoryModal.data.id, data);
                setNotice(t('expenseInventory.messages.itemUpdated'));
            } else {
                await createInventoryItem(data);
                setNotice(t('expenseInventory.messages.itemAdded'));
            }
            setInventoryModal(CLOSED_MODAL);
            fetchInventory();
        } catch (error) {
            setSaveError(toError(error, t('expenseInventory.errors.saveItem')));
        } finally {
            setIsSaving(false);
        }
    };

    const openStockMovement = (item, type) => setStockMovement({ item, type });
    const closeStockMovement = () => setStockMovement({ item: null, type: null });

    // Shows the new balance at once (row, low-stock badge and notice) from the server's answer
    const handleStockRecorded = ({ item: updated, movement }) => {
        setInventory(prev => prev.map(item => (item.id === updated.id ? { ...item, ...updated } : item)));
        closeStockMovement();
        setNotice(t(`expenseInventory.stock.recorded.${movement.type}`, {
            name: updated.itemName,
            quantity: Math.abs(movement.quantity).toLocaleString(),
            balance: Number(updated.quantity).toLocaleString()
        }));
    };

    const requestDelete = (kind, item) => {
        setDeleteError(null);
        setDeleteTarget({ kind, item });
    };

    const confirmDelete = async () => {
        const { kind, item } = deleteTarget;
        setIsDeleting(true);
        setDeleteError(null);
        try {
            if (kind === 'expense') {
                await deleteExpense(item.id);
                setNotice(t('expenseInventory.messages.expenseDeleted'));
                fetchExpenses();
            } else {
                await deleteInventoryItem(item.id);
                setNotice(t('expenseInventory.messages.itemDeleted'));
                fetchInventory();
            }
            setDeleteTarget(null);
        } catch (error) {
            setDeleteError(toError(error, t('expenseInventory.errors.delete')));
        } finally {
            setIsDeleting(false);
        }
    };

    const stockActions = (item, className = '') => (
        <div className={`flex items-center gap-2 ${className}`}>
            <button
                type="button"
                onClick={() => openStockMovement(item, 'in')}
                className={`${STOCK_BUTTON} flex-1 lg:flex-none`}
                aria-label={`${t('expenseInventory.stock.in')}: ${item.itemName}`}
            >
                <ArrowDownToLine size={18} className="text-brand" aria-hidden="true" />
                {t('expenseInventory.stock.in')}
            </button>
            <button
                type="button"
                onClick={() => openStockMovement(item, 'out')}
                className={`${STOCK_BUTTON} flex-1 lg:flex-none`}
                aria-label={`${t('expenseInventory.stock.out')}: ${item.itemName}`}
            >
                <ArrowUpFromLine size={18} className="text-brand" aria-hidden="true" />
                {t('expenseInventory.stock.out')}
            </button>
        </div>
    );

    const rowActions = (kind, item, label) => (
        <div className="flex items-center justify-end gap-1">
            {kind === 'inventory' && (
                <button
                    type="button"
                    onClick={() => setHistoryItem(item)}
                    className={ICON_BUTTON}
                    aria-label={`${t('expenseInventory.stock.historyAction')}: ${label}`}
                    title={t('expenseInventory.stock.historyAction')}
                >
                    <History size={18} aria-hidden="true" />
                </button>
            )}
            {kind === 'expense' && /^https?:\/\//i.test(item.receiptUrl || '') && (
                <a
                    href={item.receiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={ICON_BUTTON}
                    aria-label={`${t('expenseInventory.viewReceipt')}: ${label}`}
                    title={t('expenseInventory.viewReceipt')}
                >
                    <Receipt size={18} aria-hidden="true" />
                </a>
            )}
            <button
                type="button"
                onClick={() => (kind === 'expense' ? openExpenseModal(item) : openInventoryModal(item))}
                className={ICON_BUTTON}
                aria-label={`${t('expenseInventory.edit')}: ${label}`}
                title={t('expenseInventory.edit')}
            >
                <Edit size={18} aria-hidden="true" />
            </button>
            <button
                type="button"
                onClick={() => requestDelete(kind, item)}
                className={ICON_BUTTON}
                aria-label={`${t('expenseInventory.delete')}: ${label}`}
                title={t('expenseInventory.delete')}
            >
                <Trash2 size={18} aria-hidden="true" />
            </button>
        </div>
    );

    const renderExpenses = () => {
        if (isDateRangeInvalid) return null;
        if (expensesLoading) {
            return (
                <div className="flex justify-center py-16" role="status" aria-label={t('expenseInventory.loading')}>
                    <Loader2 className="h-10 w-10 animate-spin text-brand" aria-hidden="true" />
                </div>
            );
        }
        if (expensesError) {
            return <ErrorNotice error={expensesError} onRetry={fetchExpenses} />;
        }
        if (expenses.length === 0) {
            return <p className={`${CARD} p-10 text-center text-body`}>{t('expenseInventory.expensesTable.noData')}</p>;
        }
        return (
            <>
                <div className={`hidden lg:block ${CARD} overflow-x-auto`}>
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-brand-light text-brand-dark text-sm">
                                <th scope="col" className="px-4 py-4 font-medium">{t('expenseInventory.expensesTable.date')}</th>
                                <th scope="col" className="px-4 py-4 font-medium">{t('expenseInventory.expensesTable.category')}</th>
                                <th scope="col" className="px-4 py-4 font-medium">{t('expenseInventory.expensesTable.description')}</th>
                                <th scope="col" className="px-4 py-4 font-medium">{t('expenseInventory.expensesTable.vendor')}</th>
                                <th scope="col" className="px-4 py-4 font-medium text-right">{t('expenseInventory.expensesTable.amount')}</th>
                                <th scope="col" className="px-4 py-4 font-medium text-right">{t('expenseInventory.expensesTable.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-brand-light">
                            {expenses.map(exp => (
                                <tr key={exp.id} className="hover:bg-brand-light/30 transition-colors">
                                    <td className="px-4 py-4 text-sm text-body whitespace-nowrap">{formatDate(exp.expenseDate)}</td>
                                    <td className="px-4 py-4 text-sm">
                                        <span className="whitespace-nowrap border border-brand-light text-brand-dark px-2 py-1 rounded-lg text-xs font-medium">{t(`expenseInventory.categories.${exp.category}`, { defaultValue: exp.category })}</span>
                                    </td>
                                    <td className="px-4 py-4 text-sm text-body max-w-xs truncate">{exp.description}</td>
                                    <td className="px-4 py-4 text-sm text-body">{exp.vendor || '-'}</td>
                                    <td className="px-4 py-4 text-sm font-medium tabular-nums whitespace-nowrap text-body text-right">{formatTHB(exp.amount)}</td>
                                    <td className="px-4 py-4">{rowActions('expense', exp, exp.description)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <ul className="lg:hidden space-y-3">
                    {expenses.map(exp => (
                        <li key={exp.id} className={`${CARD} p-4`}>
                            <div className="flex justify-between items-start gap-3">
                                <div className="min-w-0">
                                    <p className="font-medium text-brand-dark break-words">{exp.description}</p>
                                    <p className="text-sm text-body">{formatDate(exp.expenseDate)} · {t(`expenseInventory.categories.${exp.category}`, { defaultValue: exp.category })}</p>
                                    {exp.vendor && <p className="text-sm text-body">{exp.vendor}</p>}
                                </div>
                                <p className="tabular-nums font-medium text-brand-dark shrink-0">{formatTHB(exp.amount)}</p>
                            </div>
                            <div className="mt-2 pt-2 border-t border-brand-light">{rowActions('expense', exp, exp.description)}</div>
                        </li>
                    ))}
                </ul>
            </>
        );
    };

    const renderInventory = () => {
        if (inventoryLoading) {
            return (
                <div className="flex justify-center py-16" role="status" aria-label={t('expenseInventory.loading')}>
                    <Loader2 className="h-10 w-10 animate-spin text-brand" aria-hidden="true" />
                </div>
            );
        }
        if (inventoryError) {
            return <ErrorNotice error={inventoryError} onRetry={fetchInventory} />;
        }
        if (visibleInventory.length === 0) {
            return <p className={`${CARD} p-10 text-center text-body`}>{t('expenseInventory.inventoryTable.noData')}</p>;
        }

        const lowStockBadge = (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-status-warning">
                <AlertTriangle size={14} aria-hidden="true" />
                {t('expenseInventory.inventoryTable.lowStock')}
            </span>
        );

        return (
            <>
                <div className={`hidden lg:block ${CARD} overflow-x-auto`}>
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-brand-light text-brand-dark text-sm">
                                <th scope="col" className="px-6 py-4 font-medium">{t('expenseInventory.inventoryTable.itemName')}</th>
                                <th scope="col" className="px-6 py-4 font-medium">{t('expenseInventory.inventoryTable.quantity')}</th>
                                <th scope="col" className="px-6 py-4 font-medium">{t('expenseInventory.inventoryTable.reorderLevel')}</th>
                                <th scope="col" className="px-6 py-4 font-medium">{t('expenseInventory.inventoryTable.supplier')}</th>
                                <th scope="col" className="px-6 py-4 font-medium text-right">{t('expenseInventory.inventoryTable.unitCost')}</th>
                                <th scope="col" className="px-6 py-4 font-medium">{t('expenseInventory.stock.column')}</th>
                                <th scope="col" className="px-6 py-4 font-medium text-right">{t('expenseInventory.inventoryTable.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-brand-light">
                            {visibleInventory.map(item => {
                                const isLow = isLowStock(item);
                                return (
                                    <tr key={item.id} className="hover:bg-brand-light/30 transition-colors">
                                        <td className="px-6 py-4 text-sm font-medium text-body">
                                            <span className="flex flex-wrap items-center gap-2">{item.itemName}{isLow && lowStockBadge}</span>
                                        </td>
                                        <td className={`px-6 py-4 text-sm ${isLow ? 'text-status-warning' : 'text-body'}`}>{item.quantity}</td>
                                        <td className="px-6 py-4 text-sm text-body">{item.reorderLevel}</td>
                                        <td className="px-6 py-4 text-sm text-body">{item.supplier || '-'}</td>
                                        <td className="px-6 py-4 text-sm tabular-nums whitespace-nowrap text-body text-right">{formatTHB(item.unitCost)}</td>
                                        <td className="px-6 py-4">{stockActions(item)}</td>
                                        <td className="px-6 py-4">{rowActions('inventory', item, item.itemName)}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <ul className="lg:hidden space-y-3">
                    {visibleInventory.map(item => {
                        const isLow = isLowStock(item);
                        return (
                            <li key={item.id} className={`${CARD} p-4`}>
                                <div className="flex justify-between items-start gap-3">
                                    <div className="min-w-0">
                                        <p className="font-medium text-brand-dark break-words">{item.itemName}</p>
                                        {isLow && lowStockBadge}
                                        {item.supplier && <p className="text-sm text-body">{item.supplier}</p>}
                                    </div>
                                    <p className="tabular-nums font-medium text-brand-dark shrink-0">{formatTHB(item.unitCost)}</p>
                                </div>
                                <dl className="grid grid-cols-2 gap-2 mt-3 text-sm">
                                    <div>
                                        <dt className="text-body/80">{t('expenseInventory.inventoryTable.quantity')}</dt>
                                        <dd className={isLow ? 'text-status-warning' : 'text-body'}>{item.quantity}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-body/80">{t('expenseInventory.inventoryTable.reorderLevel')}</dt>
                                        <dd className="text-body">{item.reorderLevel}</dd>
                                    </div>
                                </dl>
                                {stockActions(item, 'mt-3')}
                                <div className="mt-2 pt-2 border-t border-brand-light">{rowActions('inventory', item, item.itemName)}</div>
                            </li>
                        );
                    })}
                </ul>
            </>
        );
    };

    return (
        <DashboardLayout title={t('expenseInventory.title')}>
            <div className="flex flex-col h-full">
                <div className="mb-8">
                    <h1 className="text-2xl sm:text-3xl font-semibold leading-[1.4] text-brand-dark flex items-center gap-3">
                        {activeTab === 'expenses' ? <DollarSign className="text-brand" aria-hidden="true" /> : <Package className="text-brand" aria-hidden="true" />}
                        {t('expenseInventory.title')}
                    </h1>
                    <p className="text-body mt-1">{t('expenseInventory.subtitle')}</p>
                </div>

                <div className="flex gap-4 mb-6 border-b border-brand-light" role="tablist" aria-label={t('expenseInventory.title')} onKeyDown={handleTabKeyDown}>
                    <TabButton id="expenses-tab" active={activeTab === 'expenses'} onClick={() => setActiveTab('expenses')} controls="expenses-panel" icon={<DollarSign size={18} className="text-brand" aria-hidden="true" />}>
                        {t('expenseInventory.tabs.expenses')}
                    </TabButton>
                    <TabButton id="inventory-tab" active={activeTab === 'inventory'} onClick={() => setActiveTab('inventory')} controls="inventory-panel" icon={<Package size={18} className="text-brand" aria-hidden="true" />}>
                        {t('expenseInventory.tabs.inventory')}
                    </TabButton>
                </div>

                {/* Always mounted so screen readers hear each new message; only its text changes. */}
                <div
                    role="status"
                    aria-live="polite"
                    className={notice ? 'mb-6 p-4 rounded-lg border border-status-success bg-white text-status-success flex items-center gap-3' : 'sr-only'}
                >
                    {notice && (
                        <>
                            <CheckCircle size={20} aria-hidden="true" />
                            {notice}
                        </>
                    )}
                </div>

                {activeTab === 'expenses' && (
                    <section id="expenses-panel" role="tabpanel" aria-labelledby="expenses-tab">
                        <div className={`${CARD} p-4 mb-6 flex flex-col md:flex-row gap-4 justify-between md:items-end`}>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full md:w-auto">
                                <div>
                                    <label htmlFor="expense-filter-category" className={LABEL}>{t('expenseInventory.filters.category')}</label>
                                    <select id="expense-filter-category" value={expenseFilters.category} onChange={updateFilter('category')} className={INPUT}>
                                        <option value="">{t('expenseInventory.filters.allCategories')}</option>
                                        {CATEGORIES.map(cat => <option key={cat} value={cat}>{t(`expenseInventory.categories.${cat}`)}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="expense-filter-start" className={LABEL}>{t('expenseInventory.filters.startDate')}</label>
                                    <input id="expense-filter-start" type="date" value={expenseFilters.startDate} onChange={updateFilter('startDate')} className={INPUT} />
                                </div>
                                <div>
                                    <label htmlFor="expense-filter-end" className={LABEL}>{t('expenseInventory.filters.endDate')}</label>
                                    <input id="expense-filter-end" type="date" value={expenseFilters.endDate} min={expenseFilters.startDate || undefined} onChange={updateFilter('endDate')} className={INPUT} />
                                </div>
                            </div>
                            <button type="button" onClick={() => openExpenseModal()} className={`${BUTTON_PRIMARY} whitespace-nowrap`}>
                                <Plus size={20} aria-hidden="true" />
                                {t('expenseInventory.addExpense')}
                            </button>
                        </div>

                        {isDateRangeInvalid && (
                            <p role="alert" className={`${FIELD_ERROR} mb-6 flex items-center gap-2`}>
                                <AlertCircle size={16} aria-hidden="true" />
                                {t('expenseInventory.errors.dateRange')}
                            </p>
                        )}

                        {!isDateRangeInvalid && !expensesLoading && !expensesError && (
                            <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className={`${CARD} p-6`}>
                                    <p className="text-body text-sm">{t('expenseInventory.totalExpenses')}</p>
                                    <p className="text-2xl font-semibold tracking-tight text-brand-dark mt-1">{formatTHB(totalExpenses)}</p>
                                </div>
                            </div>
                        )}

                        {renderExpenses()}
                    </section>
                )}

                {activeTab === 'inventory' && (
                    <section id="inventory-panel" role="tabpanel" aria-labelledby="inventory-tab">
                        <div className={`${CARD} p-4 mb-6 flex flex-col md:flex-row gap-4 justify-between md:items-center`}>
                            <div className="flex flex-col md:flex-row gap-4 flex-grow md:items-center">
                                <div className="relative flex-grow max-w-md">
                                    <label htmlFor="inventory-search" className="sr-only">{t('expenseInventory.filters.searchInventory')}</label>
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand h-5 w-5" aria-hidden="true" />
                                    <input
                                        id="inventory-search"
                                        type="search"
                                        placeholder={t('expenseInventory.filters.searchInventory')}
                                        value={inventorySearch}
                                        onChange={(e) => setInventorySearch(e.target.value)}
                                        className={`${INPUT} pl-10`}
                                    />
                                </div>
                                <label className="flex items-center gap-2 cursor-pointer select-none min-h-[44px]">
                                    <input
                                        type="checkbox"
                                        checked={lowStockFilter}
                                        onChange={(e) => setLowStockFilter(e.target.checked)}
                                        className="h-5 w-5 rounded border-brand-light text-brand focus:ring-brand"
                                    />
                                    <span className="text-sm font-medium text-body">{t('expenseInventory.filters.lowStock')}</span>
                                </label>
                            </div>
                            <button type="button" onClick={() => openInventoryModal()} className={`${BUTTON_PRIMARY} whitespace-nowrap`}>
                                <Plus size={20} aria-hidden="true" />
                                {t('expenseInventory.addItem')}
                            </button>
                        </div>

                        {renderInventory()}
                    </section>
                )}
            </div>

            <ExpenseFormModal
                isOpen={expenseModal.open}
                onClose={() => setExpenseModal(CLOSED_MODAL)}
                onSubmit={handleSaveExpense}
                initialData={expenseModal.data}
                isLoading={isSaving}
                error={saveError}
                categories={CATEGORIES}
            />

            <InventoryFormModal
                isOpen={inventoryModal.open}
                onClose={() => setInventoryModal(CLOSED_MODAL)}
                onSubmit={handleSaveInventory}
                initialData={inventoryModal.data}
                isLoading={isSaving}
                error={saveError}
            />

            <StockMovementModal
                item={stockMovement.item}
                type={stockMovement.type}
                onClose={closeStockMovement}
                onRecorded={handleStockRecorded}
            />

            <StockHistoryModal
                item={historyItem}
                onClose={() => setHistoryItem(null)}
                onAdjust={(item) => {
                    setHistoryItem(null);
                    openStockMovement(item, 'adjust');
                }}
            />

            <Modal
                open={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                size="sm"
                title={deleteTarget?.kind === 'inventory' ? t('expenseInventory.deleteModal.itemTitle') : t('expenseInventory.deleteModal.expenseTitle')}
                error={deleteError}
                footer={(
                    <>
                        <button type="button" onClick={() => setDeleteTarget(null)} className={BUTTON_SECONDARY}>{t('expenseInventory.cancel')}</button>
                        <button type="button" onClick={confirmDelete} disabled={isDeleting} className={BUTTON_DANGER}>
                            {isDeleting ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Trash2 size={18} aria-hidden="true" />}
                            {t('expenseInventory.delete')}
                        </button>
                    </>
                )}
            >
                <p className="text-body">
                    {t('expenseInventory.deleteModal.confirm', {
                        name: deleteTarget?.kind === 'inventory' ? deleteTarget?.item.itemName : deleteTarget?.item.description
                    })}
                </p>
            </Modal>
        </DashboardLayout>
    );
};

export default ExpensesPage;
