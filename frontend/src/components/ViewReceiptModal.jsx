import React from 'react';
import { Printer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { formatDate, personName } from './clinical/format';
import PrintableDocument from './PrintableDocument';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from './ui/styles';
import businessConfig from '../config/business';
import { formatTHB, getPaymentReceipt, toAmount, VAT_PERCENT } from '../utils/money';

/**
 * Receipt for one payment from the invoice's ledger, with the totals as they stood after it.
 * Headings start at h3: on screen the document sits under the dialog's own h2 title.
 */
const ReceiptDocument = ({ invoice, receipt }) => {
    const { t, i18n } = useTranslation();
    const { payment, sequence, paidToDate, balanceAfter } = receipt;
    const clinicName = i18n.language === 'th' ? businessConfig.clinic.nameThai : businessConfig.clinic.name;
    const clinicAddress = i18n.language === 'th' ? businessConfig.clinic.addressThai : businessConfig.clinic.address;
    const lineItems = invoice.lineItems || [];

    return (
        <article className="text-body">
            <header className="text-center border-b-2 border-brand pb-6 mb-6">
                <h3 className="text-2xl font-semibold tracking-tight text-brand-dark">{t('billingPage.receipt.heading')}</h3>
                <p className="mt-2 font-medium text-brand-dark">{clinicName}</p>
                <p className="text-sm">{clinicAddress}</p>
                <p className="text-sm">{t('billingPage.invoice.phone', { phone: businessConfig.clinic.phone })}</p>
            </header>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
                <section>
                    <h4 className="text-sm font-medium text-brand mb-1">{t('billingPage.receipt.receivedFrom')}</h4>
                    <p className="font-medium text-brand-dark text-lg">{invoice.patient?.firstName} {invoice.patient?.lastName}</p>
                    <p className="text-sm">HN: {invoice.patientHN}</p>
                    <p className="text-sm">{t('billingPage.receipt.forInvoice', { number: invoice.invoiceNumber })}</p>
                </section>
                <section className="sm:text-right">
                    <h4 className="text-sm font-medium text-brand mb-1">{t('billingPage.receipt.number')}</h4>
                    <p className="tabular-nums font-medium text-brand-dark mb-3">{invoice.invoiceNumber}-R{String(sequence).padStart(2, '0')}</p>
                    <h4 className="text-sm font-medium text-brand mb-1">{t('billingPage.receipt.paymentDate')}</h4>
                    <p>{formatDate(payment.paymentDate, i18n.language)}</p>
                </section>
            </div>

            <table className="w-full mb-6 text-sm">
                <thead>
                    <tr className="border-b border-brand-light text-brand-dark">
                        <th scope="col" className="text-left py-2 font-medium">{t('billingPage.invoice.description')}</th>
                        <th scope="col" className="text-right py-2 font-medium">{t('billingPage.invoice.amount')}</th>
                    </tr>
                </thead>
                <tbody>
                    {lineItems.map((item, idx) => (
                        <tr key={item.treatmentId || idx} className="border-b border-brand-light last:border-0">
                            <td className="py-3">{item.description}</td>
                            <td className="py-3 text-right tabular-nums">{formatTHB(item.cost)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <dl className="border-t border-dashed border-brand-light pt-4 space-y-1">
                {(toAmount(invoice.discount) > 0 || (invoice.vatIncluded && toAmount(invoice.taxAmount) > 0)) && (
                    <div className="flex justify-between">
                        <dt>{t('billingPage.invoice.subtotal')}</dt>
                        <dd className="tabular-nums">{formatTHB(invoice.subtotal)}</dd>
                    </div>
                )}
                {toAmount(invoice.discount) > 0 && (
                    <div className="flex justify-between">
                        <dt>{t('billingPage.invoice.discount')}</dt>
                        <dd className="tabular-nums">-{formatTHB(invoice.discount)}</dd>
                    </div>
                )}
                {invoice.vatIncluded && toAmount(invoice.taxAmount) > 0 && (
                    <div className="flex justify-between">
                        <dt>{t('billingPage.invoice.vat', { rate: VAT_PERCENT })}</dt>
                        <dd className="tabular-nums">{formatTHB(invoice.taxAmount)}</dd>
                    </div>
                )}
                <div className="flex justify-between">
                    <dt>{t('billingPage.invoice.total')}</dt>
                    <dd className="tabular-nums">{formatTHB(invoice.totalAmount)}</dd>
                </div>
                <div className="flex justify-between items-center mt-4 pt-4 border-t border-brand-light">
                    <dt className="font-medium text-brand-dark text-lg">{t('billingPage.receipt.amountReceived')}</dt>
                    <dd className="tabular-nums font-semibold tracking-tight text-2xl text-brand-dark">{formatTHB(toAmount(payment.amount))}</dd>
                </div>
                <div className="flex justify-between text-sm">
                    <dt>{t('billingPage.receipt.paidBy')}</dt>
                    <dd>{t(`billingPage.paymentMethods.${payment.paymentMethod}`, { defaultValue: payment.paymentMethod })}</dd>
                </div>
                <div className="flex justify-between text-sm">
                    <dt>{t('billingPage.receipt.paidToDate')}</dt>
                    <dd className="tabular-nums">{formatTHB(paidToDate)}</dd>
                </div>
                <div className="flex justify-between font-medium">
                    <dt>{t('billingPage.receipt.balanceDue')}</dt>
                    <dd className="tabular-nums">{formatTHB(balanceAfter)}</dd>
                </div>
            </dl>

            <div className="mt-12 text-center">
                <p className="inline-block border-2 border-brand text-brand px-8 py-2 text-xl font-semibold tracking-wide -rotate-3">
                    {balanceAfter === 0 ? t('billingPage.receipt.stampPaid') : t('billingPage.receipt.stampPartial')}
                </p>
                <p className="mt-10 text-sm">
                    {t('billingPage.receipt.receivedBy', { name: personName(payment.receiver) || '-' })}
                </p>
                <p className="mt-6 text-sm text-brand">{t('billingPage.invoice.thankYou', { clinic: clinicName })}</p>
            </div>
        </article>
    );
};

/** `paymentId` picks the ledger entry to print; without it the latest payment is shown. */
const ViewReceiptModal = ({ isOpen, onClose, invoice, paymentId = null }) => {
    const { t } = useTranslation();
    const receipt = invoice ? getPaymentReceipt(invoice, paymentId) : null;
    const open = Boolean(isOpen && invoice);

    return (
        <Modal
            open={open}
            onClose={onClose}
            size="lg"
            title={t('billingPage.receipt.title')}
            footer={(
                <>
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY}>
                        {t('billingPage.close')}
                    </button>
                    {receipt && (
                        <button type="button" onClick={() => window.print()} className={BUTTON_PRIMARY}>
                            <Printer size={18} aria-hidden="true" />
                            {t('billingPage.print')}
                        </button>
                    )}
                </>
            )}
        >
            {open && (receipt ? (
                <>
                    <ReceiptDocument invoice={invoice} receipt={receipt} />
                    <PrintableDocument>
                        <ReceiptDocument invoice={invoice} receipt={receipt} />
                    </PrintableDocument>
                </>
            ) : (
                <p className="text-body">{t('billingPage.receipt.noPayment')}</p>
            ))}
        </Modal>
    );
};

export default ViewReceiptModal;
