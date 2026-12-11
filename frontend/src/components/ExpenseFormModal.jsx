import React, { useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Save, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { todayLocal } from '../utils/date';
import { roundMoney } from '../utils/money';

const FORM_ID = 'expense-form';
const MAX_AMOUNT = 99999999.99; // DECIMAL(10, 2)
const MAX_TEXT = 255;
const REQUIRED_FIELDS = ['expenseDate', 'category', 'description', 'amount'];

const emptyExpense = () => ({
    expenseDate: todayLocal(),
    category: 'Supplies',
    description: '',
    amount: '',
    vendor: '',
    receiptUrl: ''
});

const isHttpUrl = (value) => {
    try {
        return ['http:', 'https:'].includes(new URL(value).protocol);
    } catch {
        return false;
    }
};

const buildSchema = (t, categories) => yup.object({
    expenseDate: yup.string()
        .required(t('expenseInventory.expenseForm.errors.dateRequired'))
        .matches(/^\d{4}-\d{2}-\d{2}$/, t('expenseInventory.expenseForm.errors.dateRequired')),
    category: yup.string()
        .oneOf(categories, t('expenseInventory.expenseForm.errors.categoryRequired'))
        .required(t('expenseInventory.expenseForm.errors.categoryRequired')),
    description: yup.string()
        .trim()
        .required(t('expenseInventory.expenseForm.errors.descriptionRequired'))
        .max(2000, t('expenseInventory.expenseForm.errors.tooLong', { max: 2000 })),
    amount: yup.number()
        .transform((value, original) => (original === '' ? undefined : value))
        .typeError(t('expenseInventory.expenseForm.errors.amountRequired'))
        .required(t('expenseInventory.expenseForm.errors.amountRequired'))
        .moreThan(0, t('expenseInventory.expenseForm.errors.amountPositive'))
        .max(MAX_AMOUNT, t('expenseInventory.expenseForm.errors.amountTooLarge'))
        .test('cents', t('expenseInventory.expenseForm.errors.amountCents'), (value) => value === undefined || roundMoney(value) === value),
    vendor: yup.string().trim().max(MAX_TEXT, t('expenseInventory.expenseForm.errors.tooLong', { max: MAX_TEXT })),
    receiptUrl: yup.string()
        .trim()
        .max(MAX_TEXT, t('expenseInventory.expenseForm.errors.tooLong', { max: MAX_TEXT }))
        .test('http-url', t('expenseInventory.expenseForm.errors.receiptUrl'), (value) => !value || isHttpUrl(value))
});

const ExpenseFormModal = ({ isOpen, onClose, onSubmit, initialData, isLoading, error, categories }) => {
    const { t } = useTranslation();
    const isEditMode = Boolean(initialData?.id);
    const schema = useMemo(() => buildSchema(t, categories), [t, categories]);

    const { register, handleSubmit, reset, formState: { errors } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: emptyExpense()
    });

    useEffect(() => {
        if (!isOpen) return;
        reset(initialData ? {
            expenseDate: initialData.expenseDate || todayLocal(),
            category: initialData.category || 'Supplies',
            description: initialData.description || '',
            amount: initialData.amount ?? '',
            vendor: initialData.vendor || '',
            receiptUrl: initialData.receiptUrl || ''
        } : emptyExpense());
    }, [isOpen, initialData, reset]);

    const submit = ({ amount, vendor, receiptUrl, ...rest }) => onSubmit({
        ...rest,
        amount: roundMoney(amount),
        vendor: vendor || null,
        receiptUrl: receiptUrl || null
    });

    const fieldProps = (name) => ({
        id: `expense-${name}`,
        'aria-required': REQUIRED_FIELDS.includes(name) ? 'true' : undefined,
        'aria-invalid': Boolean(errors[name]),
        'aria-describedby': errors[name] ? `expense-${name}-error` : undefined,
        ...register(name)
    });

    const renderError = (name) => errors[name] && (
        <p id={`expense-${name}-error`} className={FIELD_ERROR}>{errors[name].message}</p>
    );

    const inputClass = (name) => `${INPUT} ${errors[name] ? INPUT_INVALID : ''}`;

    return (
        <Modal
            open={isOpen}
            onClose={onClose}
            title={isEditMode ? t('expenseInventory.expenseForm.editTitle') : t('expenseInventory.expenseForm.addTitle')}
            error={error}
            footer={(
                <>
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY}>{t('expenseInventory.cancel')}</button>
                    <button type="submit" form={FORM_ID} disabled={isLoading} className={BUTTON_PRIMARY}>
                        {isLoading ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                        {isEditMode ? t('expenseInventory.saveChanges') : t('expenseInventory.addExpense')}
                    </button>
                </>
            )}
        >
            <form id={FORM_ID} onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
                <p className="text-sm text-body">{t('common.requiredNote')}</p>
                <div>
                    <label htmlFor="expense-expenseDate" className={LABEL}>{t('expenseInventory.expenseForm.date')}<span aria-hidden="true"> *</span></label>
                    <input type="date" {...fieldProps('expenseDate')} className={inputClass('expenseDate')} />
                    {renderError('expenseDate')}
                </div>

                <div>
                    <label htmlFor="expense-category" className={LABEL}>{t('expenseInventory.expenseForm.category')}<span aria-hidden="true"> *</span></label>
                    <select {...fieldProps('category')} className={inputClass('category')}>
                        {categories.map(cat => (
                            <option key={cat} value={cat}>{t(`expenseInventory.categories.${cat}`)}</option>
                        ))}
                    </select>
                    {renderError('category')}
                </div>

                <div>
                    <label htmlFor="expense-description" className={LABEL}>{t('expenseInventory.expenseForm.description')}<span aria-hidden="true"> *</span></label>
                    <textarea rows="3" {...fieldProps('description')} className={inputClass('description')} placeholder={t('expenseInventory.expenseForm.descriptionPlaceholder')} />
                    {renderError('description')}
                </div>

                <div>
                    <label htmlFor="expense-amount" className={LABEL}>{t('expenseInventory.expenseForm.amount')}<span aria-hidden="true"> *</span></label>
                    <input type="number" inputMode="decimal" step="0.01" min="0.01" {...fieldProps('amount')} className={`${inputClass('amount')} tabular-nums`} placeholder="0.00" />
                    {renderError('amount')}
                </div>

                <div>
                    <label htmlFor="expense-vendor" className={LABEL}>{t('expenseInventory.expenseForm.vendor')}</label>
                    <input type="text" {...fieldProps('vendor')} className={inputClass('vendor')} placeholder={t('expenseInventory.expenseForm.vendorPlaceholder')} />
                    {renderError('vendor')}
                </div>

                <div>
                    <label htmlFor="expense-receiptUrl" className={LABEL}>{t('expenseInventory.expenseForm.receiptUrl')}</label>
                    <input type="url" inputMode="url" {...fieldProps('receiptUrl')} className={inputClass('receiptUrl')} placeholder="https://" />
                    {renderError('receiptUrl')}
                </div>
            </form>
        </Modal>
    );
};

export default ExpenseFormModal;
