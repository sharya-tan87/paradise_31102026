import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { CreditCard, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { recordPayment } from '../services/api';
import { todayLocal } from '../utils/date';
import { formatTHB, getInvoiceAmounts, roundMoney } from '../utils/money';

const PAYMENT_METHODS = ['cash', 'card', 'transfer', 'promptpay'];

const FORM_ID = 'record-payment-form';

const buildSchema = (t, balance) => yup.object({
    amount: yup.number()
        .transform((value, original) => (original === '' ? undefined : value))
        .typeError(t('billingPage.payment.errors.amountRequired'))
        .required(t('billingPage.payment.errors.amountRequired'))
        .moreThan(0, t('billingPage.payment.errors.amountPositive'))
        .max(balance, t('billingPage.payment.errors.amountExceedsBalance', { balance: formatTHB(balance) }))
        .test('cents', t('billingPage.payment.errors.amountCents'), (value) => value === undefined || roundMoney(value) === value),
    paymentDate: yup.string()
        .required(t('billingPage.payment.errors.dateRequired'))
        .test('not-future', t('billingPage.payment.errors.dateFuture'), (value) => !value || value <= todayLocal()),
    paymentMethod: yup.string()
        .oneOf(PAYMENT_METHODS, t('billingPage.payment.errors.methodRequired'))
        .required(t('billingPage.payment.errors.methodRequired'))
});

const RecordPaymentModal = ({ isOpen, onClose, invoice, onSuccess }) => {
    const { t } = useTranslation();
    const [submitError, setSubmitError] = useState(null);
    const { totalAmount, amountPaid, balance } = getInvoiceAmounts(invoice);
    const schema = useMemo(() => buildSchema(t, balance), [t, balance]);

    const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: { amount: '', paymentDate: todayLocal(), paymentMethod: 'cash' }
    });

    useEffect(() => {
        if (isOpen && invoice) {
            reset({ amount: balance, paymentDate: todayLocal(), paymentMethod: 'cash' });
        }
    }, [isOpen, invoice, balance, reset]);

    const handleClose = () => {
        setSubmitError(null);
        onClose();
    };

    const onSubmit = async ({ amount, paymentDate, paymentMethod }) => {
        setSubmitError(null);
        try {
            // The response is the updated invoice plus `payment`, the ledger row just created.
            onSuccess(await recordPayment(invoice.id, { amount: roundMoney(amount), paymentDate, paymentMethod }));
        } catch (error) {
            setSubmitError({
                message: error.message || t('billingPage.payment.errors.saveFailed'),
                details: error.details
            });
        }
    };

    const open = Boolean(isOpen && invoice);

    return (
        <Modal
            open={open}
            onClose={handleClose}
            size="sm"
            title={t('billingPage.payment.title', { number: invoice?.invoiceNumber ?? '' })}
            error={submitError}
            footer={(
                <>
                    <button type="button" onClick={handleClose} className={BUTTON_SECONDARY}>
                        {t('billingPage.cancel')}
                    </button>
                    {balance > 0 && (
                        <button type="submit" form={FORM_ID} disabled={isSubmitting} className={BUTTON_PRIMARY}>
                            {isSubmitting ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <CreditCard size={18} aria-hidden="true" />}
                            {t('billingPage.payment.submit')}
                        </button>
                    )}
                </>
            )}
        >
            {open && (
                <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                    <dl className="p-4 rounded-lg border border-brand-light space-y-2 text-body">
                        <div className="flex justify-between gap-4">
                            <dt>{t('billingPage.payment.patient')}</dt>
                            <dd className="font-medium text-right">{invoice.patient?.firstName} {invoice.patient?.lastName}</dd>
                        </div>
                        <div className="flex justify-between gap-4">
                            <dt>{t('billingPage.invoice.total')}</dt>
                            <dd className="tabular-nums">{formatTHB(totalAmount)}</dd>
                        </div>
                        <div className="flex justify-between gap-4">
                            <dt>{t('billingPage.invoice.paid')}</dt>
                            <dd className="tabular-nums">{formatTHB(amountPaid)}</dd>
                        </div>
                        <div className="flex justify-between gap-4 pt-2 border-t border-brand-light font-medium text-brand-dark">
                            <dt>{t('billingPage.invoice.balance')}</dt>
                            <dd className="tabular-nums">{formatTHB(balance)}</dd>
                        </div>
                    </dl>

                    {balance === 0 ? (
                        <p className="text-body">{t('billingPage.payment.alreadyPaid')}</p>
                    ) : (
                        <>
                            <p className="text-sm text-body">{t('common.requiredNote')}</p>
                            <div>
                                <label htmlFor="payment-amount" className={LABEL}>
                                    {t('billingPage.payment.amount')}<span aria-hidden="true"> *</span>
                                </label>
                                <input
                                    id="payment-amount"
                                    type="number"
                                    inputMode="decimal"
                                    step="0.01"
                                    min="0.01"
                                    max={balance}
                                    data-autofocus
                                    aria-required="true"
                                    aria-invalid={Boolean(errors.amount)}
                                    aria-describedby={errors.amount ? 'payment-amount-error' : undefined}
                                    {...register('amount')}
                                    className={`${INPUT} tabular-nums ${errors.amount ? INPUT_INVALID : ''}`}
                                />
                                {errors.amount && <p id="payment-amount-error" className={FIELD_ERROR}>{errors.amount.message}</p>}
                            </div>

                            <div>
                                <label htmlFor="payment-date" className={LABEL}>
                                    {t('billingPage.payment.date')}<span aria-hidden="true"> *</span>
                                </label>
                                <input
                                    id="payment-date"
                                    type="date"
                                    max={todayLocal()}
                                    aria-required="true"
                                    aria-invalid={Boolean(errors.paymentDate)}
                                    aria-describedby={errors.paymentDate ? 'payment-date-error' : undefined}
                                    {...register('paymentDate')}
                                    className={`${INPUT} ${errors.paymentDate ? INPUT_INVALID : ''}`}
                                />
                                {errors.paymentDate && <p id="payment-date-error" className={FIELD_ERROR}>{errors.paymentDate.message}</p>}
                            </div>

                            <div>
                                <label htmlFor="payment-method" className={LABEL}>
                                    {t('billingPage.payment.method')}<span aria-hidden="true"> *</span>
                                </label>
                                <select
                                    id="payment-method"
                                    aria-required="true"
                                    aria-invalid={Boolean(errors.paymentMethod)}
                                    aria-describedby={errors.paymentMethod ? 'payment-method-error' : undefined}
                                    {...register('paymentMethod')}
                                    className={`${INPUT} ${errors.paymentMethod ? INPUT_INVALID : ''}`}
                                >
                                    {PAYMENT_METHODS.map(method => (
                                        <option key={method} value={method}>{t(`billingPage.paymentMethods.${method}`)}</option>
                                    ))}
                                </select>
                                {errors.paymentMethod && <p id="payment-method-error" className={FIELD_ERROR}>{errors.paymentMethod.message}</p>}
                            </div>
                        </>
                    )}
                </form>
            )}
        </Modal>
    );
};

export default RecordPaymentModal;
