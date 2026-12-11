import React, { useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Save, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { roundMoney } from '../utils/money';

const FORM_ID = 'inventory-form';
const DEFAULT_REORDER_LEVEL = 10;
const MAX_AMOUNT = 99999999.99; // DECIMAL(10, 2)
const MAX_QUANTITY = 2147483647; // INTEGER
const MAX_TEXT = 255;
const REQUIRED_FIELDS = ['itemName', 'quantity', 'reorderLevel', 'unitCost'];

const emptyItem = { itemName: '', quantity: 0, reorderLevel: DEFAULT_REORDER_LEVEL, unitCost: '', supplier: '' };

// The quantity is set only when an item is added (its starting stock). Afterwards it changes only
// through stock movements (Stock in / Stock out / Adjust), which the server records in the history.
const buildSchema = (t, isEditMode) => {
    const count = (requiredKey) => yup.number()
        .transform((value, original) => (original === '' ? undefined : value))
        .typeError(t(requiredKey))
        .required(t(requiredKey))
        .integer(t('expenseInventory.inventoryForm.errors.wholeNumber'))
        .min(0, t('expenseInventory.inventoryForm.errors.notNegative'))
        .max(MAX_QUANTITY, t('expenseInventory.inventoryForm.errors.tooLarge'));

    return yup.object({
        itemName: yup.string()
            .trim()
            .required(t('expenseInventory.inventoryForm.errors.nameRequired'))
            .max(MAX_TEXT, t('expenseInventory.inventoryForm.errors.tooLong', { max: MAX_TEXT })),
        quantity: isEditMode ? yup.mixed().strip() : count('expenseInventory.inventoryForm.errors.quantityRequired'),
        reorderLevel: count('expenseInventory.inventoryForm.errors.reorderLevelRequired'),
        unitCost: yup.number()
            .transform((value, original) => (original === '' ? undefined : value))
            .typeError(t('expenseInventory.inventoryForm.errors.unitCostRequired'))
            .required(t('expenseInventory.inventoryForm.errors.unitCostRequired'))
            .min(0, t('expenseInventory.inventoryForm.errors.notNegative'))
            .max(MAX_AMOUNT, t('expenseInventory.inventoryForm.errors.tooLarge'))
            .test('cents', t('expenseInventory.inventoryForm.errors.unitCostCents'), (value) => value === undefined || roundMoney(value) === value),
        supplier: yup.string().trim().max(MAX_TEXT, t('expenseInventory.inventoryForm.errors.tooLong', { max: MAX_TEXT }))
    });
};

const InventoryFormModal = ({ isOpen, onClose, onSubmit, initialData, isLoading, error }) => {
    const { t } = useTranslation();
    const isEditMode = Boolean(initialData?.id);
    const schema = useMemo(() => buildSchema(t, isEditMode), [t, isEditMode]);

    const { register, handleSubmit, reset, formState: { errors } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: emptyItem
    });

    useEffect(() => {
        if (!isOpen) return;
        reset(initialData ? {
            itemName: initialData.itemName || '',
            quantity: initialData.quantity ?? 0,
            reorderLevel: initialData.reorderLevel ?? DEFAULT_REORDER_LEVEL,
            unitCost: initialData.unitCost ?? '',
            supplier: initialData.supplier || ''
        } : emptyItem);
    }, [isOpen, initialData, reset]);

    const submit = ({ unitCost, supplier, quantity, ...rest }) => onSubmit({
        ...rest,
        ...(isEditMode ? {} : { quantity }),
        unitCost: roundMoney(unitCost),
        supplier: supplier || null
    });

    const fieldProps = (name) => ({
        id: `inventory-${name}`,
        'aria-required': REQUIRED_FIELDS.includes(name) ? 'true' : undefined,
        'aria-invalid': Boolean(errors[name]),
        'aria-describedby': errors[name] ? `inventory-${name}-error` : undefined,
        ...register(name)
    });

    const renderError = (name) => errors[name] && (
        <p id={`inventory-${name}-error`} className={FIELD_ERROR}>{errors[name].message}</p>
    );

    const inputClass = (name) => `${INPUT} ${errors[name] ? INPUT_INVALID : ''}`;

    return (
        <Modal
            open={isOpen}
            onClose={onClose}
            title={isEditMode ? t('expenseInventory.inventoryForm.editTitle') : t('expenseInventory.inventoryForm.addTitle')}
            error={error}
            footer={(
                <>
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY}>{t('expenseInventory.cancel')}</button>
                    <button type="submit" form={FORM_ID} disabled={isLoading} className={BUTTON_PRIMARY}>
                        {isLoading ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                        {isEditMode ? t('expenseInventory.saveChanges') : t('expenseInventory.addItem')}
                    </button>
                </>
            )}
        >
            <form id={FORM_ID} onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
                <p className="text-sm text-body">{t('common.requiredNote')}</p>
                <div>
                    <label htmlFor="inventory-itemName" className={LABEL}>{t('expenseInventory.inventoryForm.itemName')}<span aria-hidden="true"> *</span></label>
                    <input type="text" {...fieldProps('itemName')} className={inputClass('itemName')} placeholder={t('expenseInventory.inventoryForm.itemNamePlaceholder')} />
                    {renderError('itemName')}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {isEditMode ? (
                        <div>
                            <label htmlFor="inventory-quantity" className={LABEL}>{t('expenseInventory.inventoryForm.currentQuantity')}</label>
                            <input
                                id="inventory-quantity"
                                type="text"
                                readOnly
                                value={Number(initialData.quantity ?? 0).toLocaleString()}
                                aria-describedby="inventory-quantity-hint"
                                className={`${INPUT} bg-brand-light/30 font-medium text-brand-dark`}
                            />
                            <p id="inventory-quantity-hint" className="mt-1 text-sm text-body">{t('expenseInventory.inventoryForm.quantityEditHint')}</p>
                        </div>
                    ) : (
                        <div>
                            <label htmlFor="inventory-quantity" className={LABEL}>{t('expenseInventory.inventoryForm.initialQuantity')}<span aria-hidden="true"> *</span></label>
                            <input type="number" inputMode="numeric" step="1" min="0" {...fieldProps('quantity')} className={inputClass('quantity')} />
                            {renderError('quantity')}
                        </div>
                    )}
                    <div>
                        <label htmlFor="inventory-reorderLevel" className={LABEL}>{t('expenseInventory.inventoryForm.reorderLevel')}<span aria-hidden="true"> *</span></label>
                        <input type="number" inputMode="numeric" step="1" min="0" {...fieldProps('reorderLevel')} className={inputClass('reorderLevel')} />
                        {renderError('reorderLevel')}
                    </div>
                </div>

                <div>
                    <label htmlFor="inventory-unitCost" className={LABEL}>{t('expenseInventory.inventoryForm.unitCost')}<span aria-hidden="true"> *</span></label>
                    <input type="number" inputMode="decimal" step="0.01" min="0" {...fieldProps('unitCost')} className={`${inputClass('unitCost')} tabular-nums`} placeholder="0.00" />
                    {renderError('unitCost')}
                </div>

                <div>
                    <label htmlFor="inventory-supplier" className={LABEL}>{t('expenseInventory.inventoryForm.supplier')}</label>
                    <input type="text" {...fieldProps('supplier')} className={inputClass('supplier')} placeholder={t('expenseInventory.inventoryForm.supplierPlaceholder')} />
                    {renderError('supplier')}
                </div>
            </form>
        </Modal>
    );
};

export default InventoryFormModal;
