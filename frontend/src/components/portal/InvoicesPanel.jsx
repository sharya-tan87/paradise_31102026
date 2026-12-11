import React from 'react';
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react';
import { AlertCircle, ChevronDown, Link2Off, Receipt } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import StatusBadge from '../StatusBadge';
import ErrorNotice from '../ui/ErrorNotice';
import { formatCurrency, formatDate } from '../clinical/format';
import businessConfig from '../../config/business';
import { SectionLoading, EmptyState } from './PortalStates';
import { isOverdue, normalizeLineItem } from './portalFormat';

const byDateDescending = (a, b) => String(b.invoiceDate || '').localeCompare(String(a.invoiceDate || ''));

const InvoiceCard = ({ invoice }) => {
    const { t, i18n } = useTranslation();
    const language = i18n.language;
    const items = (Array.isArray(invoice.lineItems) ? invoice.lineItems : []).map(normalizeLineItem);
    const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
    const balance = Number(invoice.balance) || 0;
    const subtotal = Number(invoice.subtotal);
    const discount = Number(invoice.discount) || 0;
    const tax = Number(invoice.taxAmount) || 0;
    // Older responses carry no breakdown: show it only when the server sent a subtotal
    const hasBreakdown = invoice.subtotal !== undefined && invoice.subtotal !== null && Number.isFinite(subtotal);
    const overdue = isOverdue(invoice);
    const { phone, phoneHref } = businessConfig.clinic;

    return (
        <Disclosure as="li" className="rounded-xl border border-brand-light bg-white">
            {({ open }) => (
                <>
                    <div className="p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                                <p className="font-medium text-brand-dark">
                                    {t('patientDashboard.invoices.number', { number: invoice.invoiceNumber })}
                                </p>
                                <p className="text-sm text-body">
                                    {t('patientDashboard.invoices.issued', { date: formatDate(invoice.invoiceDate, language) })}
                                    {invoice.dueDate && ` • ${t('patientDashboard.invoices.due', { date: formatDate(invoice.dueDate, language) })}`}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                                {overdue && (
                                    <span className="inline-flex items-center gap-1 text-sm font-medium text-status-danger">
                                        <AlertCircle className="h-4 w-4" aria-hidden="true" />
                                        {t('patientDashboard.invoices.overdue')}
                                    </span>
                                )}
                                <StatusBadge status={invoice.paymentStatus} type="invoice" size="md" audience="patient" />
                            </div>
                        </div>

                        <dl className="mt-3 grid grid-cols-2 gap-3">
                            <div>
                                <dt className="text-sm text-body">{t('patientDashboard.invoices.total')}</dt>
                                <dd className="font-medium text-brand-dark">{formatCurrency(invoice.total, language)}</dd>
                            </div>
                            <div>
                                <dt className="text-sm text-body">{t('patientDashboard.invoices.balance')}</dt>
                                <dd className={`font-medium ${balance > 0 ? 'text-brand-dark' : 'text-body'}`}>{formatCurrency(balance, language)}</dd>
                            </div>
                        </dl>
                        {balance > 0 && (
                            <p className="mt-2 text-sm text-body">
                                {t('patientDashboard.invoices.howToPay')}{' '}
                                <a
                                    href={phoneHref}
                                    className="font-medium text-brand underline-offset-2 transition-colors hover:text-brand-dark hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-lg"
                                >
                                    {phone}
                                </a>
                            </p>
                        )}

                        <DisclosureButton className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-lg px-2 -mx-2 font-medium text-brand transition-colors hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                            {open ? t('patientDashboard.invoices.hideDetails') : t('patientDashboard.invoices.showDetails')}
                            <span className="sr-only">{` ${invoice.invoiceNumber}`}</span>
                            <ChevronDown className={`h-5 w-5 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </DisclosureButton>
                    </div>

                    <DisclosurePanel className="space-y-5 border-t border-brand-light p-4">
                        <section>
                            <h3 className="mb-2 text-sm font-medium text-brand-dark">{t('patientDashboard.invoices.items')}</h3>
                            {items.length > 0 ? (
                                <ul className="divide-y divide-brand-light">
                                    {items.map((item, index) => (
                                        <li key={index} className="flex items-start justify-between gap-4 py-2 text-sm">
                                            <div>
                                                <p className="text-body">
                                                    {item.label || t('patientDashboard.invoices.item')}
                                                    {item.quantity && ` × ${item.quantity}`}
                                                </p>
                                                {item.date && <p className="text-body/80">{formatDate(item.date, language)}</p>}
                                            </div>
                                            <p className="shrink-0 font-medium text-brand-dark">
                                                {item.amount === null ? '-' : formatCurrency(item.amount, language)}
                                            </p>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="text-sm text-body">{t('patientDashboard.invoices.noItems')}</p>
                            )}
                        </section>

                        {hasBreakdown && (
                            <dl className="space-y-1 border-t border-brand-light pt-3 text-sm" data-testid="invoice-breakdown">
                                <div className="flex justify-between gap-4">
                                    <dt className="text-body">{t('patientDashboard.invoices.subtotal')}</dt>
                                    <dd className="font-medium text-brand-dark">{formatCurrency(subtotal, language)}</dd>
                                </div>
                                {discount > 0 && (
                                    <div className="flex justify-between gap-4">
                                        <dt className="text-body">{t('patientDashboard.invoices.discount')}</dt>
                                        <dd className="font-medium text-brand-dark">-{formatCurrency(discount, language)}</dd>
                                    </div>
                                )}
                                {tax > 0 && (
                                    <div className="flex justify-between gap-4">
                                        <dt className="text-body">{t('patientDashboard.invoices.vat')}</dt>
                                        <dd className="font-medium text-brand-dark">{formatCurrency(tax, language)}</dd>
                                    </div>
                                )}
                                <div className="flex justify-between gap-4 border-t border-brand-light pt-1">
                                    <dt className="font-medium text-brand-dark">{t('patientDashboard.invoices.total')}</dt>
                                    <dd className="font-medium text-brand-dark">{formatCurrency(invoice.total, language)}</dd>
                                </div>
                            </dl>
                        )}

                        <section>
                            <h3 className="mb-2 text-sm font-medium text-brand-dark">{t('patientDashboard.invoices.payments')}</h3>
                            {payments.length > 0 ? (
                                <ul className="divide-y divide-brand-light">
                                    {payments.map((payment, index) => (
                                        <li key={`${payment.paymentDate}-${index}`} className="flex items-start justify-between gap-4 py-2 text-sm">
                                            <p className="text-body">
                                                {formatDate(payment.paymentDate, language)}
                                                {payment.paymentMethod && ` • ${t(`billingPage.paymentMethods.${payment.paymentMethod}`, { defaultValue: payment.paymentMethod })}`}
                                            </p>
                                            <p className="shrink-0 font-medium text-brand-dark">{formatCurrency(payment.amount, language)}</p>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="text-sm text-body">{t('patientDashboard.invoices.noPayments')}</p>
                            )}
                        </section>
                    </DisclosurePanel>
                </>
            )}
        </Disclosure>
    );
};

/** The signed-in patient's invoices. `resource` is usePortalResource(getPortalInvoices). */
const InvoicesPanel = ({ resource }) => {
    const { t } = useTranslation();
    const { data, loading, error, reload } = resource;

    if (loading) return <SectionLoading />;
    if (error) {
        return <ErrorNotice error={error} title={t('patientDashboard.invoices.loadFailed')} onRetry={reload} />;
    }
    if (data?.linked === false) {
        return <EmptyState icon={Link2Off}>{t('patientDashboard.invoices.notLinked')}</EmptyState>;
    }

    const invoices = [...(data?.invoices || [])].sort(byDateDescending);
    if (invoices.length === 0) {
        return <EmptyState icon={Receipt}>{t('patientDashboard.invoices.empty')}</EmptyState>;
    }

    return (
        <ul className="space-y-3">
            {invoices.map((invoice) => <InvoiceCard key={invoice.invoiceNumber} invoice={invoice} />)}
        </ul>
    );
};

export default InvoicesPanel;
