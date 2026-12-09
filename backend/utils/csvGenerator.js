const { Parser } = require('@json2csv/plainjs');
const { toDecimalString } = require('./money');
const { labelsFor, formatDate, formatMonth, paymentMethodLabel, expenseCategoryLabel } = require('./reportLocale');

/*
 * Every cell goes through neutraliseCell: spreadsheet apps execute text starting with = + - @ TAB or
 * CR as a formula (CSV injection), so such text is prefixed with a single quote. Plain numbers
 * ("-120.50") cannot be formulas and are left untouched. Output starts with a UTF-8 BOM so Excel
 * shows Thai text correctly. All amounts in `data` are integer satang.
 *
 * Each generator takes `lang` ('th' default, 'en'; wording from reportLocale.js). Amount cells stay
 * plain numbers in both languages so spreadsheets can total them; the Thai headers say "(บาท)".
 */
const FORMULA_TRIGGER = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

const neutraliseCell = (value) => {
    if (typeof value !== 'string') {
        return value;
    }
    return FORMULA_TRIGGER.test(value) && !PLAIN_NUMBER.test(value) ? `'${value}` : value;
};

const toCsv = (fields, rows) => {
    const safeRows = rows.map((row) =>
        Object.fromEntries(fields.map((field) => [field, neutraliseCell(row[field])]))
    );
    return new Parser({ fields, withBOM: true }).parse(safeRows);
};

const amount = toDecimalString;

exports.generatePandLCSV = (data, lang) => {
    const L = labelsFor(lang).pAndL;
    const C = L.csv;
    const row = (category, description, value) =>
        ({ [C.category]: category, [C.description]: description, [C.amount]: value });
    return toCsv([C.category, C.description, C.amount], [
        row(C.revenue, L.paymentsCollected, amount(data.totalRevenue)),
        row(C.revenue, C.invoicesWithPayments, String(data.invoiceCount)),
        ...data.expensesByCategory.map((item) =>
            row(C.expenses, expenseCategoryLabel(item.category, lang), amount(item.amount))),
        row(C.expenses, L.totalExpenses, amount(data.totalExpenses)),
        row(C.summary, L.netProfit, amount(data.netProfit))
    ]);
};

exports.generateDailyCollectionsCSV = (data, lang) => {
    const C = labelsFor(lang).dailyCollections.csv;
    const unknown = labelsFor(lang).unknownPatient;
    return toCsv(
        [C.date, C.invoice, C.patient, C.method, C.amount],
        [
            ...data.collections.map((item) => ({
                [C.date]: formatDate(item.date, lang),
                [C.invoice]: item.invoiceNumber,
                [C.patient]: item.patientName || unknown,
                [C.method]: paymentMethodLabel(item.paymentMethod, lang),
                [C.amount]: amount(item.amount)
            })),
            { [C.patient]: C.total, [C.amount]: amount(data.totalAmount) }
        ]
    );
};

exports.generateMonthlySummaryCSV = (data, lang) => {
    const C = labelsFor(lang).monthlySummary.csv;
    return toCsv(
        [C.month, C.collected, C.invoices, C.average],
        [
            ...data.months.map((item) => ({
                [C.month]: formatMonth(item.month, lang),
                [C.collected]: amount(item.revenue),
                [C.invoices]: String(item.invoiceCount),
                [C.average]: amount(item.averageInvoice)
            })),
            {
                [C.month]: C.grandTotal,
                [C.collected]: amount(data.grandTotal),
                [C.invoices]: String(data.invoiceCount)
            }
        ]
    );
};
