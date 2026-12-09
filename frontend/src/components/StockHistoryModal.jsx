import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardCheck, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import ErrorNotice from './ui/ErrorNotice';
import { BUTTON_SECONDARY } from './ui/styles';
import { MOVEMENT_ICONS } from './clinical/stock';
import { formatDateTime, personName } from './clinical/format';
import { getStockMovements } from '../services/api';

const PAGE_SIZE = 20;

const signed = (value) => (value > 0 ? `+${value.toLocaleString()}` : value.toLocaleString());

const performerName = (performer) => (performer ? personName(performer) || performer.username : null);

const TypeLabel = ({ type, label }) => {
    const Icon = MOVEMENT_ICONS[type] || ClipboardCheck;
    return (
        <span className="inline-flex items-center gap-1.5 font-medium text-brand-dark">
            <Icon size={16} className="text-brand" aria-hidden="true" />
            {label}
        </span>
    );
};

// Mounted only while open, so each open starts at the newest page
const StockHistoryDialog = ({ item, onClose, onAdjust }) => {
    const { t, i18n } = useTranslation();
    const [page, setPage] = useState(1);
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setResult(await getStockMovements(item.id, { page, limit: PAGE_SIZE }));
        } catch (loadError) {
            setError(loadError?.message || t('expenseInventory.stock.errors.loadHistory'));
        } finally {
            setLoading(false);
        }
    }, [item.id, page, t]);

    useEffect(() => {
        load();
    }, [load]);

    const movements = result?.data || [];
    const totalPages = result?.pagination?.totalPages || 1;
    const balance = result?.item?.quantity ?? item.quantity;
    const typeLabel = (type) => t(`expenseInventory.stock.types.${type}`);
    const when = (movement) => formatDateTime(movement.created_at || movement.createdAt, i18n.language);
    const who = (movement) => performerName(movement.performer) || t('expenseInventory.stock.history.system');

    const renderBody = () => {
        if (loading && !result) {
            return (
                <div className="flex justify-center py-12" role="status" aria-label={t('expenseInventory.loading')}>
                    <Loader2 className="h-8 w-8 animate-spin text-brand" aria-hidden="true" />
                </div>
            );
        }
        if (error) {
            return <ErrorNotice error={error} title={t('expenseInventory.stock.errors.loadHistory')} onRetry={load} />;
        }
        if (movements.length === 0) {
            return <p className="py-10 text-center text-body">{t('expenseInventory.stock.history.empty')}</p>;
        }
        return (
            <div aria-busy={loading}>
                <div className="hidden overflow-x-auto rounded-lg border border-brand-light md:block">
                    <table className="w-full border-collapse text-left text-sm">
                        <caption className="sr-only">{t('expenseInventory.stock.history.title', { name: item.itemName })}</caption>
                        <thead>
                            <tr className="bg-brand-light text-brand-dark">
                                <th scope="col" className="px-4 py-3 font-medium">{t('expenseInventory.stock.history.date')}</th>
                                <th scope="col" className="px-4 py-3 font-medium">{t('expenseInventory.stock.history.type')}</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium">{t('expenseInventory.stock.history.change')}</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium">{t('expenseInventory.stock.history.balance')}</th>
                                <th scope="col" className="px-4 py-3 font-medium">{t('expenseInventory.stock.history.note')}</th>
                                <th scope="col" className="px-4 py-3 font-medium">{t('expenseInventory.stock.history.by')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-brand-light">
                            {movements.map((movement) => (
                                <tr key={movement.id}>
                                    <td className="whitespace-nowrap px-4 py-3 text-body">{when(movement)}</td>
                                    <td className="px-4 py-3"><TypeLabel type={movement.type} label={typeLabel(movement.type)} /></td>
                                    <td className="px-4 py-3 text-right tabular-nums text-body">{signed(movement.quantity)}</td>
                                    <td className="px-4 py-3 text-right tabular-nums font-medium text-brand-dark">{movement.balanceAfter.toLocaleString()}</td>
                                    <td className="max-w-[12rem] break-words px-4 py-3 text-body">{movement.note || '-'}</td>
                                    <td className="px-4 py-3 text-body">{who(movement)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <ul className="space-y-3 md:hidden">
                    {movements.map((movement) => (
                        <li key={movement.id} className="rounded-lg border border-brand-light p-4">
                            <div className="flex items-start justify-between gap-3">
                                <TypeLabel type={movement.type} label={typeLabel(movement.type)} />
                                <span className="tabular-nums font-medium text-brand-dark">{signed(movement.quantity)}</span>
                            </div>
                            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                                <dt className="text-body/80">{t('expenseInventory.stock.history.balance')}</dt>
                                <dd className="text-right tabular-nums text-brand-dark">{movement.balanceAfter.toLocaleString()}</dd>
                                <dt className="text-body/80">{t('expenseInventory.stock.history.date')}</dt>
                                <dd className="text-right text-body">{when(movement)}</dd>
                                <dt className="text-body/80">{t('expenseInventory.stock.history.by')}</dt>
                                <dd className="text-right text-body">{who(movement)}</dd>
                            </dl>
                            {movement.note && <p className="mt-2 break-words border-t border-brand-light pt-2 text-sm text-body">{movement.note}</p>}
                        </li>
                    ))}
                </ul>

                {totalPages > 1 && (
                    <nav className="mt-4 flex items-center justify-between gap-3" aria-label={t('expenseInventory.stock.history.pages')}>
                        <button type="button" className={BUTTON_SECONDARY} onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || loading}>
                            <ChevronLeft size={18} aria-hidden="true" />
                            {t('expenseInventory.stock.history.newer')}
                        </button>
                        <span className="text-sm text-body" aria-live="polite">
                            {t('expenseInventory.stock.history.pageOf', { page, total: totalPages })}
                        </span>
                        <button type="button" className={BUTTON_SECONDARY} onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages || loading}>
                            {t('expenseInventory.stock.history.older')}
                            <ChevronRight size={18} aria-hidden="true" />
                        </button>
                    </nav>
                )}
            </div>
        );
    };

    const footer = (
        <>
            {onAdjust && (
                <button type="button" className={BUTTON_SECONDARY} onClick={() => onAdjust({ ...item, quantity: balance })}>
                    <ClipboardCheck size={18} aria-hidden="true" />
                    {t('expenseInventory.stock.adjust')}
                </button>
            )}
            <button type="button" className={BUTTON_SECONDARY} onClick={onClose}>{t('expenseInventory.stock.close')}</button>
        </>
    );

    return (
        <Modal open onClose={onClose} size="xl" title={t('expenseInventory.stock.history.title', { name: item.itemName })} footer={footer}>
            <p className="mb-4 text-body">
                {t('expenseInventory.stock.currentBalance')}: <span className="font-semibold text-brand-dark">{Number(balance).toLocaleString()}</span>
            </p>
            {renderBody()}
        </Modal>
    );
};

/**
 * An inventory item's stock movements, newest first, paginated.
 *   item      the item, or null when closed
 *   onAdjust  optional (item) => void: shows an "Adjust balance" action (stock count correction)
 */
const StockHistoryModal = ({ item, onClose, onAdjust }) => (
    item ? <StockHistoryDialog key={item.id} item={item} onClose={onClose} onAdjust={onAdjust} /> : null
);

export default StockHistoryModal;
