const { Parser } = require('@json2csv/plainjs');
const { toDecimalString } = require('./money');

/*
 * Every cell goes through neutraliseCell: spreadsheet apps execute text starting with = + - @ TAB or
 * CR as a formula (CSV injection), so such text is prefixed with a single quote. Plain numbers
 * ("-120.50") cannot be formulas and are left untouched. Output starts with a UTF-8 BOM so Excel
 * shows Thai text correctly. All amounts in `data` are integer satang.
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

exports.generatePandLCSV = (data) => toCsv(['Category', 'Description', 'Amount'], [
    { Category: 'Revenue', Description: 'Payments collected', Amount: amount(data.totalRevenue) },
    { Category: 'Revenue', Description: 'Invoices with payments', Amount: String(data.invoiceCount) },
    ...data.expensesByCategory.map((row) => ({
        Category: 'Expenses',
        Description: row.category,
        Amount: amount(row.amount)
    })),
    { Category: 'Expenses', Description: 'Total Expenses', Amount: amount(data.totalExpenses) },
    { Category: 'Summary', Description: 'Net Profit', Amount: amount(data.netProfit) }
]);

exports.generateDailyCollectionsCSV = (data) => toCsv(
    ['Payment Date', 'Invoice Number', 'Patient Name', 'Payment Method', 'Amount Collected'],
    [
        ...data.collections.map((item) => ({
            'Payment Date': item.date,
            'Invoice Number': item.invoiceNumber,
            'Patient Name': item.patientName,
            'Payment Method': item.paymentMethod,
            'Amount Collected': amount(item.amount)
        })),
        { 'Patient Name': 'TOTAL', 'Amount Collected': amount(data.totalAmount) }
    ]
);

exports.generateMonthlySummaryCSV = (data) => toCsv(
    ['Month', 'Collected', 'Invoices', 'Average per Invoice'],
    [
        ...data.months.map((item) => ({
            Month: item.month,
            Collected: amount(item.revenue),
            Invoices: String(item.invoiceCount),
            'Average per Invoice': amount(item.averageInvoice)
        })),
        {
            Month: 'GRAND TOTAL',
            Collected: amount(data.grandTotal),
            Invoices: String(data.invoiceCount)
        }
    ]
);
