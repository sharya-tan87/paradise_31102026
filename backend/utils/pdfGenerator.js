const path = require('path');
const PDFDocument = require('pdfkit');
const { clinic } = require('../config/business');
const { toDecimalString } = require('./money');
const { nowInClinic } = require('./clinicTime');

/*
 * Reports embed the brand font Prompt (SIL Open Font License, see assets/fonts/OFL.txt). The
 * built-in PDF fonts (Helvetica etc.) have no Thai glyphs and no ฿ sign. All amounts in `data`
 * are integer satang.
 */
const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const FONTS = {
    regular: { name: 'Prompt', file: path.join(FONT_DIR, 'Prompt-Regular.ttf') },
    semibold: { name: 'Prompt-SemiBold', file: path.join(FONT_DIR, 'Prompt-SemiBold.ttf') }
};

const COLORS = {
    deepNavy: '#214491',
    tealBlue: '#2D7C9C',
    lightBlue: '#CEE0F3',
    body: '#334155'
};

const TABLE_HEADER_STYLE = { font: FONTS.semibold.name, color: COLORS.deepNavy, size: 10 };
const TABLE_BODY_STYLE = { font: FONTS.regular.name, color: COLORS.body, size: 9.5 };

const MARGIN = 50;
const FOOTER_SPACE = 40;
const CELL_GUTTER = 16;

const baht = (satang) => {
    const [whole, fraction] = toDecimalString(Math.abs(satang)).split('.');
    const sign = satang < 0 ? '-' : '';
    return `${sign}฿${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}`;
};

const createDocument = (options) => {
    const doc = new PDFDocument({ margin: MARGIN, bufferPages: true, ...options });
    Object.values(FONTS).forEach(({ name, file }) => doc.registerFont(name, file));
    doc.font(FONTS.regular.name);
    return doc;
};

const contentWidth = (doc) => doc.page.width - MARGIN * 2;
const pageBottom = (doc) => doc.page.height - MARGIN - FOOTER_SPACE;

const addHeader = (doc, title, dateRange) => {
    const width = contentWidth(doc);
    doc.font(FONTS.semibold.name).fontSize(22).fillColor(COLORS.deepNavy)
        .text(title, MARGIN, MARGIN, { width, align: 'center' });
    doc.font(FONTS.regular.name).fontSize(12).fillColor(COLORS.tealBlue)
        .text(clinic.name, { width, align: 'center' });
    doc.fontSize(10).fillColor(COLORS.body)
        .text(`Period: ${dateRange.startDate} to ${dateRange.endDate}`, { width, align: 'center' });
    doc.moveDown(1);
    doc.strokeColor(COLORS.lightBlue).lineWidth(2)
        .moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).stroke();
    doc.moveDown(1);
};

// Footers are drawn on every buffered page once the content is complete.
const addFooters = (doc) => {
    const { date, time } = nowInClinic();
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        // The footer sits inside the bottom margin; without this PDFKit would start a new page.
        doc.page.margins.bottom = 0;
        const bottom = doc.page.height - MARGIN - 20;
        doc.font(FONTS.regular.name).fontSize(8).fillColor(COLORS.body)
            .text(`Generated on ${date} ${time} (${clinic.timezone})  ·  Page ${i + 1} of ${range.count}`,
                MARGIN, bottom, { width: contentWidth(doc), align: 'center', lineBreak: false })
            .text(`${clinic.name} - Confidential`, MARGIN, bottom + 11,
                { width: contentWidth(doc), align: 'center', lineBreak: false });
    }
};

const toBuffer = (build) => new Promise((resolve, reject) => {
    try {
        const doc = build();
        const chunks = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        addFooters(doc);
        doc.end();
    } catch (error) {
        reject(error);
    }
});

const sectionTitle = (doc, text) => {
    doc.font(FONTS.semibold.name).fontSize(14).fillColor(COLORS.deepNavy).text(text, MARGIN);
    doc.moveDown(0.3);
    doc.font(FONTS.regular.name);
};

const line = (doc, label, value, { size = 11, color = COLORS.body } = {}) => {
    const y = doc.y;
    const width = contentWidth(doc);
    doc.fontSize(size).fillColor(color);
    doc.text(label, MARGIN, y, { width: width * 0.6 });
    doc.text(value, MARGIN + width * 0.6, y, { width: width * 0.4, align: 'right' });
    doc.moveDown(0.2);
};

/**
 * Draws a table, starting a new page (with the header row repeated) when the next row would run
 * into the footer.
 * @param {Array<{ header: string, width: number, align?: string }>} columns widths as fractions
 * @param {string[][]} rows
 */
const table = (doc, columns, rows) => {
    const width = contentWidth(doc);
    const xs = [];
    columns.reduce((x, column) => { xs.push(x); return x + column.width * width; }, MARGIN);
    // Leave a gutter after each cell so right-aligned figures do not touch the next column.
    const cellWidth = (i) => columns[i].width * width - CELL_GUTTER;

    const rowHeight = (cells, { font, size }) => {
        doc.font(font).fontSize(size);
        return Math.max(...cells.map((cell, i) => doc.heightOfString(cell, { width: cellWidth(i) }))) + 6;
    };

    const drawCells = (cells, style) => {
        const height = rowHeight(cells, style);
        const y = doc.y;
        doc.font(style.font).fontSize(style.size).fillColor(style.color);
        cells.forEach((cell, i) => {
            doc.text(cell, xs[i], y, { width: cellWidth(i), align: columns[i].align || 'left' });
        });
        doc.y = y + height;
    };

    const drawHeader = () => {
        drawCells(columns.map((c) => c.header), TABLE_HEADER_STYLE);
        doc.strokeColor(COLORS.tealBlue).lineWidth(1)
            .moveTo(MARGIN, doc.y - 2).lineTo(MARGIN + width, doc.y - 2).stroke();
        doc.y += 4;
    };

    drawHeader();
    rows.forEach((cells) => {
        if (doc.y + rowHeight(cells, TABLE_BODY_STYLE) > pageBottom(doc)) {
            doc.addPage();
            drawHeader();
        }
        drawCells(cells, TABLE_BODY_STYLE);
    });
    doc.x = MARGIN;
};

exports.generatePandLPDF = (data) => toBuffer(() => {
    const doc = createDocument();
    addHeader(doc, 'Profit & Loss Report', data.dateRange);

    sectionTitle(doc, 'Revenue (payments collected)');
    line(doc, 'Payments collected', baht(data.totalRevenue));
    doc.fontSize(9).fillColor(COLORS.body).text(`Invoices with payments in period: ${data.invoiceCount}`, MARGIN);
    doc.moveDown(1);

    sectionTitle(doc, 'Expenses');
    data.expensesByCategory.forEach((row) => line(doc, row.category, baht(row.amount), { size: 10 }));
    line(doc, 'Total Expenses', baht(data.totalExpenses));
    doc.moveDown(0.8);

    sectionTitle(doc, 'Summary');
    line(doc, 'Net Profit', baht(data.netProfit), { size: 12, color: COLORS.tealBlue });
    return doc;
});

exports.generateDailyCollectionsPDF = (data) => toBuffer(() => {
    const doc = createDocument({ size: 'A4', layout: 'landscape' });
    addHeader(doc, 'Daily Collections Report', data.dateRange);

    table(doc, [
        { header: 'Payment Date', width: 0.15 },
        { header: 'Invoice #', width: 0.19 },
        { header: 'Patient', width: 0.34 },
        { header: 'Method', width: 0.14 },
        { header: 'Collected', width: 0.18, align: 'right' }
    ], data.collections.map((row) => [
        row.date,
        row.invoiceNumber,
        row.patientName,
        row.paymentMethod,
        baht(row.amount)
    ]));

    doc.moveDown(1);
    line(doc, 'Total Collections', baht(data.totalAmount), { size: 12, color: COLORS.tealBlue });
    return doc;
});

exports.generateMonthlySummaryPDF = (data) => toBuffer(() => {
    const doc = createDocument();
    addHeader(doc, 'Monthly Collections Summary', data.dateRange);

    table(doc, [
        { header: 'Month', width: 0.25 },
        { header: 'Collected', width: 0.27, align: 'right' },
        { header: 'Invoices', width: 0.18, align: 'right' },
        { header: 'Average per Invoice', width: 0.30, align: 'right' }
    ], data.months.map((row) => [
        row.month,
        baht(row.revenue),
        String(row.invoiceCount),
        baht(row.averageInvoice)
    ]));

    doc.moveDown(1);
    line(doc, 'Grand Total', baht(data.grandTotal), { size: 12, color: COLORS.tealBlue });
    return doc;
});
