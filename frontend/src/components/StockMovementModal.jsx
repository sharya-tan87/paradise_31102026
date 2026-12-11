import React, { useEffect, useId, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { recordStockMovement } from '../services/api';
import { MAX_BALANCE, MAX_MOVEMENT_QUANTITY, MOVEMENT_ICONS, NOTE_MAX_LENGTH } from './clinical/stock';

const QUANTITY_LABEL_KEYS = {
    in: 'expenseInventory.stock.quantityIn',
    out: 'expenseInventory.stock.quantityOut',
    adjust: 'expenseInventory.stock.countedQuantity',
};

const buildSchema = (t, type, balance) => {
    const k = (key) => `expenseInventory.stock.errors.${key}`;
    let quantity = yup.number()
        .transform((value, original) => (original === '' ? undefined : value))
        .typeError(t(k('quantityRequired')))
        .required(t(k('quantityRequired')))
        .integer(t(k('wholeNumber')));

    if (type === 'adjust') {
        quantity = quantity
            .min(0, t(k('notNegative')))
            .max(MAX_BALANCE, t(k('tooLarge'), { max: MAX_BALANCE.toLocaleString() }))
            .notOneOf([balance], t(k('sameAsBalance')));
    } else {
        quantity = quantity
            .min(1, t(k('positive')))
            .max(MAX_MOVEMENT_QUANTITY, t(k('tooLarge'), { max: MAX_MOVEMENT_QUANTITY.toLocaleString() }));
        if (type === 'out') {
            quantity = quantity.max(balance, t(k('exceedsBalance'), { balance }));
        }
    }

    let note = yup.string().trim().max(NOTE_MAX_LENGTH, t(k('noteTooLong'), { max: NOTE_MAX_LENGTH }));
    if (type === 'adjust') note = note.required(t(k('noteRequired')));

    return yup.object({ quantity, note });
};

/** The balance after the movement, or null while the quantity is not a usable whole number. */
const previewBalance = (type, balance, raw) => {
    const quantity = Number(raw);
    if (raw === '' || raw === undefined || !Number.isInteger(quantity) || quantity < 0) return null;
    if (type === 'in') return balance + quantity;
    if (type === 'out') return balance - quantity;
    return quantity;
};

// Mounted only while open, so each open starts empty
const StockMovementDialog = ({ item, type, onClose, onRecorded }) => {
    const { t } = useTranslation();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;
    const formId = `${idPrefix}-form`;
    const balance = Number(item.quantity) || 0;
    const schema = useMemo(() => buildSchema(t, type, balance), [t, type, balance]);
    const [error, setError] = useState(null);

    const { register, handleSubmit, control, setFocus, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: { quantity: '', note: '' },
    });

    const outOfStock = type === 'out' && balance === 0;

    useEffect(() => {
        if (!outOfStock) setFocus('quantity');
    }, [outOfStock, setFocus]);

    const after = previewBalance(type, balance, useWatch({ control, name: 'quantity' }));
    const afterIsInvalid = after !== null && after < 0;

    const onSubmit = async ({ quantity, note }) => {
        setError(null);
        try {
            const result = await recordStockMovement(item.id, { type, quantity, note: note || null });
            onRecorded(result);
        } catch (saveError) {
            setError(saveError?.code === 'INSUFFICIENT_STOCK'
                ? { message: t('expenseInventory.stock.errors.insufficient') }
                : { message: saveError?.message || t('expenseInventory.stock.errors.save'), details: saveError?.details });
        }
    };

    const describedBy = (name, ...extra) => [errors[name] ? fieldId(`${name}-error`) : null, ...extra].filter(Boolean).join(' ') || undefined;
    const Icon = MOVEMENT_ICONS[type];

    const footer = (
        <>
            <button type="button" onClick={onClose} className={BUTTON_SECONDARY} disabled={isSubmitting}>
                {t('expenseInventory.cancel')}
            </button>
            {!outOfStock && (
                <button type="submit" form={formId} className={BUTTON_PRIMARY} disabled={isSubmitting}>
                    {isSubmitting ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Icon size={18} aria-hidden="true" />}
                    {t(`expenseInventory.stock.confirm.${type}`)}
                </button>
            )}
        </>
    );

    return (
        <Modal
            open
            onClose={onClose}
            size="sm"
            title={t(`expenseInventory.stock.title.${type}`, { name: item.itemName })}
            error={error}
            footer={footer}
        >
            <dl className="mb-5 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-brand-light p-3">
                    <dt className="text-sm text-body">{t('expenseInventory.stock.currentBalance')}</dt>
                    <dd className="text-2xl font-semibold text-brand-dark">{balance.toLocaleString()}</dd>
                </div>
                <div className="rounded-lg border border-brand-light bg-brand-light/30 p-3">
                    <dt className="text-sm text-body">{t('expenseInventory.stock.balanceAfter')}</dt>
                    <dd
                        id={fieldId('after')}
                        className={`text-2xl font-semibold ${afterIsInvalid ? 'text-status-danger' : 'text-brand-dark'}`}
                        aria-live="polite"
                    >
                        {after === null ? '–' : after.toLocaleString()}
                    </dd>
                </div>
            </dl>

            {outOfStock ? (
                <p role="alert" className="text-body">{t('expenseInventory.stock.outOfStock')}</p>
            ) : (
                <form id={formId} onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                    <p className="text-sm text-body">{t('common.requiredNote')}</p>
                    <div>
                        <label htmlFor={fieldId('quantity')} className={LABEL}>
                            {t(QUANTITY_LABEL_KEYS[type])}<span aria-hidden="true"> *</span>
                        </label>
                        <input
                            id={fieldId('quantity')}
                            type="number"
                            inputMode="numeric"
                            step="1"
                            min={type === 'adjust' ? 0 : 1}
                            max={type === 'out' ? balance : undefined}
                            aria-required="true"
                            aria-invalid={errors.quantity ? 'true' : 'false'}
                            aria-describedby={describedBy('quantity', type === 'out' ? fieldId('quantity-hint') : null)}
                            {...register('quantity')}
                            className={`${INPUT} ${errors.quantity ? INPUT_INVALID : ''}`}
                        />
                        {type === 'out' && (
                            <p id={fieldId('quantity-hint')} className="mt-1 text-sm text-body">
                                {t('expenseInventory.stock.outHint', { balance: balance.toLocaleString() })}
                            </p>
                        )}
                        {errors.quantity && <p id={fieldId('quantity-error')} className={FIELD_ERROR}>{errors.quantity.message}</p>}
                    </div>
                    <div>
                        <label htmlFor={fieldId('note')} className={LABEL}>
                            {type === 'adjust'
                                ? <>{t('expenseInventory.stock.note')}<span aria-hidden="true"> *</span></>
                                : t('expenseInventory.stock.noteOptional')}
                        </label>
                        <textarea
                            id={fieldId('note')}
                            rows={2}
                            maxLength={NOTE_MAX_LENGTH}
                            aria-required={type === 'adjust' ? 'true' : undefined}
                            aria-invalid={errors.note ? 'true' : 'false'}
                            aria-describedby={describedBy('note')}
                            placeholder={t(`expenseInventory.stock.notePlaceholder.${type}`)}
                            {...register('note')}
                            className={`${INPUT} ${errors.note ? INPUT_INVALID : ''}`}
                        />
                        {errors.note && <p id={fieldId('note-error')} className={FIELD_ERROR}>{errors.note.message}</p>}
                    </div>
                </form>
            )}
        </Modal>
    );
};

/**
 * Records a stock-in, stock-out or count adjustment for one inventory item.
 *   item        { id, itemName, quantity }    the item, with its current balance
 *   type        'in' | 'out' | 'adjust' | null (null = closed)
 *   onRecorded  ({ item, movement }) => void   called with the server's result (new balance)
 */
const StockMovementModal = ({ item, type, onClose, onRecorded }) => (
    item && type ? <StockMovementDialog key={`${item.id}-${type}`} item={item} type={type} onClose={onClose} onRecorded={onRecorded} /> : null
);

export default StockMovementModal;
