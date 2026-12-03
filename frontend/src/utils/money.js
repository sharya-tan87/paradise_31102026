import businessConfig from '../config/business';

/** Rounds to 2 decimals (half away from zero), avoiding binary float drift such as 1.005 -> 1.00. */
export const roundMoney = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    const cents = Math.round(Number((Math.abs(n) * 100).toPrecision(15)));
    return (n < 0 ? -cents : cents) / 100;
};

/** Parses an API decimal (often a string such as "1500.00") into a rounded number; invalid values become 0. */
export const toAmount = (value) => roundMoney(parseFloat(value) || 0);

export const sumMoney = (values) => roundMoney(values.reduce((sum, value) => sum + toAmount(value), 0));

const thbFormatter = new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

export const formatTHB = (value) => thbFormatter.format(toAmount(value));

export const VAT_RATE = businessConfig.tax.vatRate;

/** VAT rate as a display percentage, e.g. 0.07 -> 7. */
export const VAT_PERCENT = roundMoney(VAT_RATE * 100);

/**
 * Mirrors the server's invoice maths: the discount comes off the subtotal, then VAT is
 * ADDED on top of the discounted amount when `addVat` is true (the API calls this flag `vatIncluded`).
 */
export const computeInvoiceTotals = ({ subtotal, discount = 0, addVat }) => {
    const roundedSubtotal = roundMoney(subtotal);
    const roundedDiscount = roundMoney(discount);
    const taxableAmount = roundMoney(Math.max(0, roundedSubtotal - roundedDiscount));
    const taxAmount = addVat ? roundMoney(taxableAmount * VAT_RATE) : 0;
    return {
        subtotal: roundedSubtotal,
        discount: roundedDiscount,
        taxableAmount,
        taxAmount,
        totalAmount: roundMoney(taxableAmount + taxAmount)
    };
};

/**
 * One entry of the invoice's payment ledger (`invoice.payments`, oldest first) with the running
 * totals a receipt needs. Defaults to the latest payment; returns null when nothing was paid.
 */
export const getPaymentReceipt = (invoice, paymentId = null) => {
    const payments = invoice?.payments || [];
    const index = paymentId ? payments.findIndex(p => p.id === paymentId) : payments.length - 1;
    if (index < 0) return null;
    const paidToDate = sumMoney(payments.slice(0, index + 1).map(p => p.amount));
    return {
        payment: payments[index],
        sequence: index + 1,
        paidToDate,
        balanceAfter: roundMoney(Math.max(0, toAmount(invoice.totalAmount) - paidToDate))
    };
};

/** Paid and outstanding amounts of an invoice per the API contract (balance = total - amountPaid). */
export const getInvoiceAmounts = (invoice) => {
    const totalAmount = toAmount(invoice?.totalAmount);
    const amountPaid = toAmount(invoice?.amountPaid);
    return {
        totalAmount,
        amountPaid,
        balance: roundMoney(Math.max(0, totalAmount - amountPaid))
    };
};
