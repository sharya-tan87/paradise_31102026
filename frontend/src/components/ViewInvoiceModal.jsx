import React from 'react';
import { CreditCard, Printer, Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { formatDate, personName } from './clinical/format';
import PrintableDocument from './PrintableDocument';
import StatusBadge from './StatusBadge';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ICON_BUTTON } from './ui/styles';
import businessConfig from '../config/business';
import { formatTHB, getInvoiceAmounts, toAmount, VAT_PERCENT } from '../utils/money';

/**
 * `onViewReceipt` adds a receipt button per payment (screen only; the printed copy omits it).
 * Headings start at h3: on screen the document sits under the dialog's own h2 title.
 */
const InvoiceDocument = ({ invoice, onViewReceipt }) => {
    const { t, i18n } = useTranslation();
    const { totalAmount, amountPaid, balance } = getInvoiceAmounts(invoice);
    const discount = toAmount(invoice.discount);
    const taxAmount = toAmount(invoice.taxAmount);
    const clinicName = i18n.language === 'th' ? businessConfig.clinic.nameThai : businessConfig.clinic.name;
    const clinicAddress = i18n.language === 'th' ? businessConfig.clinic.addressThai : businessConfig.clinic.address;
    const lineItems = invoice.lineItems || [];
    const payments = invoice.payments || [];

    return (
        <article className="text-body">
            <header className="text-center mb-8">
                <h3 className="text-3xl font-semibold tracking-tight text-brand-dark">{clinicName}</h3>
                <p className="mt-1">{clinicAddress}</p>
                <p>{t('billingPage.invoice.phone', { phone: businessConfig.clinic.phone })}</p>
            </header>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-8">
                <section>
                    <h4 className="text-sm font-medium text-brand mb-2">{t('billingPage.invoice.billTo')}</h4>
                    <p className="font-medium text-brand-dark">{invoice.patient?.firstName} {invoice.patient?.lastName}</p>
                    <p className="text-sm">HN: {invoice.patientHN}</p>
                    {invoice.patient?.phone && <p className="text-sm">{t('billingPage.invoice.phone', { phone: invoice.patient.phone })}</p>}
                </section>
                <section className="sm:text-right">
                    <h4 className="text-sm font-medium text-brand mb-2">{t('billingPage.invoice.heading')}</h4>
                    <p className="tabular-nums font-medium text-xl text-brand-dark">{invoice.invoiceNumber}</p>
                    <p className="text-sm">{t('billingPage.invoice.date')}: {formatDate(invoice.invoiceDate, i18n.language)}</p>
                    {invoice.dueDate && <p className="text-sm">{t('billingPage.invoice.dueDate')}: {formatDate(invoice.dueDate, i18n.language)}</p>}
                    <div className="mt-2">
                        <StatusBadge type="invoice" status={invoice.paymentStatus} />
                    </div>
                </section>
            </div>

            <table className="w-full mb-6 text-sm">
                <thead>
                    <tr className="bg-brand-light text-brand-dark">
                        <th scope="col" className="text-left p-3 font-medium">{t('billingPage.invoice.description')}</th>
                        <th scope="col" className="text-left p-3 font-medium">{t('billingPage.invoice.itemDate')}</th>
                        <th scope="col" className="text-right p-3 font-medium">{t('billingPage.invoice.amount')}</th>
                    </tr>
                </thead>
                <tbody>
                    {lineItems.map((item, idx) => (
                        <tr key={item.treatmentId || idx} className="border-b border-brand-light">
                            <td className="p-3">{item.description}</td>
                            <td className="p-3">{formatDate(item.date, i18n.language)}</td>
                            <td className="p-3 text-right tabular-nums">{formatTHB(item.cost)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <dl className="ml-auto w-full sm:w-72 space-y-2">
                <div className="flex justify-between">
                    <dt>{t('billingPage.invoice.subtotal')}</dt>
                    <dd className="tabular-nums">{formatTHB(invoice.subtotal)}</dd>
                </div>
                {discount > 0 && (
                    <div className="flex justify-between">
                        <dt>{t('billingPage.invoice.discount')}</dt>
                        <dd className="tabular-nums">-{formatTHB(discount)}</dd>
                    </div>
                )}
                {invoice.vatIncluded && taxAmount > 0 && (
                    <div className="flex justify-between">
                        <dt>{t('billingPage.invoice.vat', { rate: VAT_PERCENT })}</dt>
                        <dd className="tabular-nums">{formatTHB(taxAmount)}</dd>
                    </div>
                )}
                <div className="flex justify-between text-lg font-semibold text-brand-dark pt-2 border-t-2 border-brand">
                    <dt>{t('billingPage.invoice.total')}</dt>
                    <dd className="tabular-nums">{formatTHB(totalAmount)}</dd>
                </div>
                <div className="flex justify-between">
                    <dt>{t('billingPage.invoice.paid')}</dt>
                    <dd className="tabular-nums">{formatTHB(amountPaid)}</dd>
                </div>
                <div className="flex justify-between font-medium text-brand-dark">
                    <dt>{t('billingPage.invoice.balance')}</dt>
                    <dd className="tabular-nums">{formatTHB(balance)}</dd>
                </div>
            </dl>

            {payments.length > 0 && (
                <section className="mt-8" aria-labelledby="invoice-payments-heading">
                    <h4 id="invoice-payments-heading" className="text-sm font-medium text-brand mb-2">{t('billingPage.invoice.payments')}</h4>
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-brand-light text-brand-dark">
                                <th scope="col" className="text-left py-2 font-medium">{t('billingPage.invoice.itemDate')}</th>
                                <th scope="col" className="text-left py-2 font-medium">{t('billingPage.payment.method')}</th>
                                <th scope="col" className="text-left py-2 font-medium">{t('billingPage.invoice.receivedBy')}</th>
                                <th scope="col" className="text-right py-2 font-medium">{t('billingPage.invoice.amount')}</th>
                                {onViewReceipt && <th scope="col" className="py-2"><span className="sr-only">{t('billingPage.actions.receipt')}</span></th>}
                            </tr>
                        </thead>
                        <tbody>
                            {payments.map(payment => (
                                <tr key={payment.id} className="border-b border-brand-light last:border-0">
                                    <td className="py-2">{formatDate(payment.paymentDate, i18n.language)}</td>
                                    <td className="py-2">{t(`billingPage.paymentMethods.${payment.paymentMethod}`, { defaultValue: payment.paymentMethod })}</td>
                                    <td className="py-2">{personName(payment.receiver) || '-'}</td>
                                    <td className="py-2 text-right tabular-nums">{formatTHB(payment.amount)}</td>
                                    {onViewReceipt && (
                                        <td className="py-1 text-right">
                                            <button
                                                type="button"
                                                onClick={() => onViewReceipt(payment.id)}
                                                className={ICON_BUTTON}
                                                aria-label={`${t('billingPage.actions.receipt')} ${formatDate(payment.paymentDate, i18n.language)}`}
                                                title={t('billingPage.actions.receipt')}
                                            >
                                                <Receipt size={18} aria-hidden="true" />
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>
            )}

            <footer className="mt-12 text-center text-sm text-brand">
                {t('billingPage.invoice.thankYou', { clinic: clinicName })}
            </footer>
        </article>
    );
};

/** `onTakePayment` adds a primary "Take payment now" action while a balance is due. */
const ViewInvoiceModal = ({ isOpen, onClose, invoice, onViewReceipt, onTakePayment }) => {
    const { t } = useTranslation();
    const open = Boolean(isOpen && invoice);
    const canTakePayment = Boolean(onTakePayment) && open && getInvoiceAmounts(invoice).balance > 0;

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="xl"
            title={t('billingPage.invoice.title', { number: invoice?.invoiceNumber ?? '' })}
            footer={(
                <>
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY}>
                        {t('billingPage.close')}
                    </button>
                    <button type="button" onClick={() => window.print()} className={canTakePayment ? BUTTON_SECONDARY : BUTTON_PRIMARY}>
                        <Printer size={18} aria-hidden="true" />
                        {t('billingPage.print')}
                    </button>
                    {canTakePayment && (
                        <button type="button" onClick={onTakePayment} className={BUTTON_PRIMARY}>
                            <CreditCard size={18} aria-hidden="true" />
                            {t('billingPage.actions.takePayment')}
                        </button>
                    )}
                </>
            )}
        >
            {open && (
                <>
                    <InvoiceDocument invoice={invoice} onViewReceipt={onViewReceipt} />
                    <PrintableDocument>
                        <InvoiceDocument invoice={invoice} />
                    </PrintableDocument>
                </>
            )}
        </Modal>
    );
};

export default ViewInvoiceModal;
