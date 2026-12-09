const path = require('path');
const PDFDocument = require('pdfkit');
const { clinic } = require('../config/business');
const { toDecimalString } = require('./money');
const { nowInClinic } = require('./clinicTime');
const { labelsFor, formatDate, formatMonth, paymentMethodLabel, expenseCategoryLabel } = require('./reportLocale');

/*
 * Reports embed the brand font Prompt (SIL Open Font License, see assets/fonts/OFL.txt). The
 * built-in PDF fonts (Helvetica etc.) have no Thai glyphs and no ฿ sign; PDFKit's font engine
 * (fontkit) applies Prompt's OpenType mark positioning, so Thai vowels and tone marks stack
 * correctly. All amounts in `data` are integer satang. Each generator takes `lang` ('th' default,
 * 'en'); wording comes from reportLocale.js.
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

const UNI_NAME = /^uni((?:[0-9A-F]{4})+)$/;
const LATIN_LIGATURE = /^f[fil]+$/; // fi, fl, ffi, ...

/**
 * Unicode code points a glyph stands for: from the cmap, else from its name ('uni0E4D0E49',
 * 'fi', 'yoYingthai.less' = a variant of the cmap glyph 'yoYingthai', 'ru_lakkhangyaothai' =
 * the glyphs 'ruthai' + 'lakkhangyaothai').
 */
const codePointsOfGlyph = (font, id, byName) => {
    const mapped = font._cmapProcessor.codePointsForGlyph(id);
    if (mapped.length > 0) return mapped;
    const base = (font.getGlyph(id).name || '').split('.')[0];
    const uni = UNI_NAME.exec(base);
    if (uni) return uni[1].match(/.{4}/g).map((hex) => parseInt(hex, 16));
    if (LATIN_LIGATURE.test(base)) return [...base].map((char) => char.codePointAt(0));
    const parts = base.split('_').map((part) => byName.get(part) || byName.get(`${part}thai`));
    return parts.every(Boolean) ? parts.flat() : [];
};

/**
 * Keeps Thai text copyable/searchable in the PDF. fontkit caches each glyph with the code points of
 * its first use, and PDFKit builds the ToUnicode map from that. Prompt decomposes sara am (ำ) into
 * nikhahit + sara aa, so the first ำ in a document would leave the shared sara aa glyph (า) with no
 * code points and every later า would extract as garbage. Giving every glyph its own code points
 * up front fixes that (ำ then extracts as the equivalent ํ + า); it also maps ligatures (fi) and
 * the short/less Thai consonant variants. Rendering is unaffected.
 */
const primeGlyphCodePoints = (doc) => {
    const font = doc._font && doc._font.font; // PDFKit's EmbeddedFont wraps a fontkit font
    if (!font || !font._cmapProcessor || font.__codePointsPrimed) return;
    const byName = new Map();
    for (let id = 0; id < font.numGlyphs; id += 1) {
        const mapped = font._cmapProcessor.codePointsForGlyph(id);
        if (mapped.length > 0) byName.set(font.getGlyph(id).name, mapped);
    }
    for (let id = 0; id < font.numGlyphs; id += 1) {
        const glyph = font.getGlyph(id);
        if (glyph.codePoints.length === 0) {
            glyph.codePoints = codePointsOfGlyph(font, id, byName);
        }
    }
    font.__codePointsPrimed = true;
};

const createDocument = (options) => {
    const doc = new PDFDocument({ margin: MARGIN, bufferPages: true, ...options });
    Object.values(FONTS).forEach(({ name, file }) => {
        doc.registerFont(name, file);
        doc.font(name);
        primeGlyphCodePoints(doc);
    });
    doc.font(FONTS.regular.name);
    return doc;
};

const contentWidth = (doc) => doc.page.width - MARGIN * 2;
const pageBottom = (doc) => doc.page.height - MARGIN - FOOTER_SPACE;

const clinicNameFor = (L) => L.clinicName || clinic.name;

const addHeader = (doc, title, dateRange, lang) => {
    const L = labelsFor(lang);
    const width = contentWidth(doc);
    doc.font(FONTS.semibold.name).fontSize(22).fillColor(COLORS.deepNavy)
        .text(title, MARGIN, MARGIN, { width, align: 'center' });
    doc.font(FONTS.regular.name).fontSize(12).fillColor(COLORS.tealBlue)
        .text(clinicNameFor(L), { width, align: 'center' });
    doc.fontSize(10).fillColor(COLORS.body)
        .text(L.period(formatDate(dateRange.startDate, lang), formatDate(dateRange.endDate, lang)),
            { width, align: 'center' });
    doc.moveDown(1);
    doc.strokeColor(COLORS.lightBlue).lineWidth(2)
        .moveTo(MARGIN, doc.y).lineTo(MARGIN + width, doc.y).stroke();
    doc.moveDown(1);
};

// Footers are drawn on every buffered page once the content is complete.
const addFooters = (doc, lang) => {
    const L = labelsFor(lang);
    const { date, time } = nowInClinic();
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
        doc.switchToPage(i);
        // The footer sits inside the bottom margin; without this PDFKit would start a new page.
        doc.page.margins.bottom = 0;
        const bottom = doc.page.height - MARGIN - 20;
        doc.font(FONTS.regular.name).fontSize(8).fillColor(COLORS.body)
            .text(L.generatedOn(formatDate(date, lang), time, clinic.timezone, i + 1, range.count),
                MARGIN, bottom, { width: contentWidth(doc), align: 'center', lineBreak: false })
            .text(L.confidential(clinicNameFor(L)), MARGIN, bottom + 11,
                { width: contentWidth(doc), align: 'center', lineBreak: false });
    }
};

const toBuffer = (build, lang) => new Promise((resolve, reject) => {
    try {
        const doc = build();
        const chunks = [];
        doc.on('data', (chunk) => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);
        addFooters(doc, lang);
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

exports.generatePandLPDF = (data, lang) => toBuffer(() => {
    const L = labelsFor(lang).pAndL;
    const doc = createDocument();
    addHeader(doc, L.title, data.dateRange, lang);

    sectionTitle(doc, L.revenueSection);
    line(doc, L.paymentsCollected, baht(data.totalRevenue));
    doc.fontSize(9).fillColor(COLORS.body).text(L.invoicesWithPayments(data.invoiceCount), MARGIN);
    doc.moveDown(1);

    sectionTitle(doc, L.expensesSection);
    data.expensesByCategory.forEach((row) =>
        line(doc, expenseCategoryLabel(row.category, lang), baht(row.amount), { size: 10 }));
    line(doc, L.totalExpenses, baht(data.totalExpenses));
    doc.moveDown(0.8);

    sectionTitle(doc, L.summarySection);
    line(doc, L.netProfit, baht(data.netProfit), { size: 12, color: COLORS.tealBlue });
    return doc;
}, lang);

exports.generateDailyCollectionsPDF = (data, lang) => toBuffer(() => {
    const L = labelsFor(lang).dailyCollections;
    const unknown = labelsFor(lang).unknownPatient;
    const doc = createDocument({ size: 'A4', layout: 'landscape' });
    addHeader(doc, L.title, data.dateRange, lang);

    table(doc, [
        { header: L.date, width: 0.15 },
        { header: L.invoice, width: 0.19 },
        { header: L.patient, width: 0.34 },
        { header: L.method, width: 0.14 },
        { header: L.collected, width: 0.18, align: 'right' }
    ], data.collections.map((row) => [
        formatDate(row.date, lang),
        row.invoiceNumber,
        row.patientName || unknown,
        paymentMethodLabel(row.paymentMethod, lang),
        baht(row.amount)
    ]));

    doc.moveDown(1);
    line(doc, L.total, baht(data.totalAmount), { size: 12, color: COLORS.tealBlue });
    return doc;
}, lang);

exports.generateMonthlySummaryPDF = (data, lang) => toBuffer(() => {
    const L = labelsFor(lang).monthlySummary;
    const doc = createDocument();
    addHeader(doc, L.title, data.dateRange, lang);

    table(doc, [
        { header: L.month, width: 0.25 },
        { header: L.collected, width: 0.27, align: 'right' },
        { header: L.invoices, width: 0.18, align: 'right' },
        { header: L.average, width: 0.30, align: 'right' }
    ], data.months.map((row) => [
        formatMonth(row.month, lang),
        baht(row.revenue),
        String(row.invoiceCount),
        baht(row.averageInvoice)
    ]));

    doc.moveDown(1);
    line(doc, L.grandTotal, baht(data.grandTotal), { size: 12, color: COLORS.tealBlue });
    return doc;
}, lang);
