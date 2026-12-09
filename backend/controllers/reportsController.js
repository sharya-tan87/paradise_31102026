const Joi = require('joi');
const { Op, fn, col } = require('sequelize');
const { Invoice, Expense, Patient, Payment } = require('../models');
const pdfGenerator = require('../utils/pdfGenerator');
const csvGenerator = require('../utils/csvGenerator');
const { dateOnly, toDetails, sendValidationError } = require('../utils/validation');
const { toSatang } = require('../utils/money');
const { todayInClinic, monthRange } = require('../utils/clinicTime');
const { sendError } = require('../services/errors');
const { recordAudit } = require('../services/auditService');
const { REPORT_LANGUAGES, DEFAULT_REPORT_LANGUAGE } = require('../utils/reportLocale');

// Revenue in every report is money actually collected: the payments ledger, dated by paymentDate.
// Report data is language-neutral; the generators render it in `lang` (Thai by default).

const querySchema = Joi.object({
    startDate: dateOnly,
    endDate: dateOnly,
    format: Joi.string().valid('pdf', 'csv').required(),
    lang: Joi.string().valid(...REPORT_LANGUAGES).default(DEFAULT_REPORT_LANGUAGE)
});

/** Validates the query; defaults to the current clinic month up to today. */
const parseReportQuery = (query) => {
    const { error, value } = querySchema.validate(query, { abortEarly: false });
    if (error) {
        return { details: toDetails(error) };
    }
    const today = todayInClinic();
    const startDate = value.startDate || monthRange(today).start;
    const endDate = value.endDate || today;
    if (startDate > endDate) {
        return { details: [{ field: 'endDate', message: 'endDate must not be before startDate' }] };
    }
    return { value: { startDate, endDate, format: value.format, lang: value.lang } };
};

const sendReport = async (res, name, { format, lang }, data, generators) => {
    const filename = `${name}_${data.dateRange.startDate}_${data.dateRange.endDate}.${format}`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Language', lang);
    if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        return res.send(generators.csv(data, lang));
    }
    const pdf = await generators.pdf(data, lang);
    res.setHeader('Content-Type', 'application/pdf');
    return res.send(pdf);
};

/** Wraps a report builder with query validation and the contract error responses. */
const reportHandler = (name, failureMessage, build, generators) => async (req, res) => {
    const { details, value } = parseReportQuery(req.query);
    if (details) {
        return sendValidationError(res, details);
    }
    try {
        const { startDate, endDate } = value;
        const data = { dateRange: { startDate, endDate }, ...(await build({ startDate, endDate })) };
        const response = await sendReport(res, name, value, data, generators);
        recordAudit(req, { action: 'REPORT_GENERATED', entityType: 'report', entityId: name, metadata: { format: value.format, lang: value.lang, startDate, endDate } });
        return response;
    } catch (err) {
        return sendError(res, err, failureMessage);
    }
};

const buildPandL = async (period) => {
    const [collected, expenseRows] = await Promise.all([
        Payment.summarise(period.startDate, period.endDate),
        Expense.findAll({
            attributes: ['category', [fn('SUM', col('amount')), 'total']],
            where: { expenseDate: { [Op.between]: [period.startDate, period.endDate] } },
            group: ['category'],
            order: [['category', 'ASC']],
            raw: true
        })
    ]);

    const expensesByCategory = expenseRows.map((row) => ({ category: row.category, amount: toSatang(row.total) }));
    const totalRevenue = collected.total;
    const totalExpenses = expensesByCategory.reduce((sum, row) => sum + row.amount, 0);
    return {
        totalRevenue,
        invoiceCount: collected.invoiceCount,
        expensesByCategory,
        totalExpenses,
        netProfit: totalRevenue - totalExpenses
    };
};

const buildDailyCollections = async (period) => {
    const payments = await Payment.findAll({
        where: Payment.inPeriod(period.startDate, period.endDate),
        include: [{
            model: Invoice,
            as: 'invoice',
            attributes: ['invoiceNumber'],
            include: [{ model: Patient, as: 'patient', attributes: ['firstName', 'lastName'] }]
        }],
        order: [['paymentDate', 'ASC'], ['created_at', 'ASC'], ['id', 'ASC']]
    });

    const collections = payments.map((payment) => {
        const { patient } = payment.invoice;
        return {
            date: payment.paymentDate,
            invoiceNumber: payment.invoice.invoiceNumber,
            patientName: patient ? `${patient.firstName} ${patient.lastName}` : null,
            paymentMethod: payment.paymentMethod,
            amount: toSatang(payment.amount)
        };
    });
    return {
        collections,
        totalAmount: collections.reduce((sum, row) => sum + row.amount, 0)
    };
};

// An invoice paid in several months counts once in each of them, and once in the period's invoiceCount.
const buildMonthlySummary = async (period) => {
    const [rows, overall] = await Promise.all([
        Payment.summariseByMonth(period.startDate, period.endDate),
        Payment.summarise(period.startDate, period.endDate)
    ]);

    const months = rows.map((row) => ({
        month: row.month, // 'YYYY-MM'
        revenue: row.total,
        invoiceCount: row.invoiceCount,
        averageInvoice: Math.round(row.total / row.invoiceCount)
    }));
    return {
        months,
        grandTotal: overall.total,
        invoiceCount: overall.invoiceCount
    };
};

exports.generatePandL = reportHandler('p-and-l', 'Failed to generate P&L report', buildPandL, {
    csv: csvGenerator.generatePandLCSV,
    pdf: pdfGenerator.generatePandLPDF
});

exports.generateDailyCollections = reportHandler(
    'daily-collections',
    'Failed to generate Daily Collections report',
    buildDailyCollections,
    { csv: csvGenerator.generateDailyCollectionsCSV, pdf: pdfGenerator.generateDailyCollectionsPDF }
);

exports.generateMonthlySummary = reportHandler(
    'monthly-summary',
    'Failed to generate Monthly Summary report',
    buildMonthlySummary,
    { csv: csvGenerator.generateMonthlySummaryCSV, pdf: pdfGenerator.generateMonthlySummaryPDF }
);
