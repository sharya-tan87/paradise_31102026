const { formatDate, formatMonth, labelsFor, paymentMethodLabel, expenseCategoryLabel } = require('../../utils/reportLocale');
const { generateDailyCollectionsPDF, generateMonthlySummaryPDF, generatePandLPDF } = require('../../utils/pdfGenerator');

describe('report locale helpers', () => {
    it('formats Thai dates and months in the Buddhist era', () => {
        expect(formatDate('2026-12-31', 'th')).toBe('31 ธ.ค. 2569');
        expect(formatMonth('2027-02', 'th')).toBe('กุมภาพันธ์ 2570');
    });

    it('keeps the English formats unchanged', () => {
        expect(formatDate('2026-12-31', 'en')).toBe('2026-12-31');
        expect(formatMonth('2027-02', 'en')).toBe('Feb 2027');
        expect(paymentMethodLabel('transfer', 'en')).toBe('transfer');
        expect(expenseCategoryLabel('Rent', 'en')).toBe('Rent');
    });

    it('falls back to Thai for an unknown language and passes unknown enum values through', () => {
        expect(labelsFor('fr').pAndL.title).toBe('งบกำไรขาดทุน');
        expect(paymentMethodLabel('cheque', 'th')).toBe('cheque');
    });
});

describe('PDF generation in both languages', () => {
    const dateRange = { startDate: '2026-11-01', endDate: '2026-11-30' };
    const cases = [
        ['P&L', generatePandLPDF, {
            dateRange, totalRevenue: 100000, invoiceCount: 2,
            expensesByCategory: [{ category: 'Supplies', amount: 2500 }], totalExpenses: 2500, netProfit: 97500
        }],
        ['daily collections', generateDailyCollectionsPDF, {
            dateRange,
            collections: [{ date: '2026-11-02', invoiceNumber: 'INV-1', patientName: 'สมหญิง ทดสอบ', paymentMethod: 'cash', amount: 100000 }],
            totalAmount: 100000
        }],
        ['monthly summary', generateMonthlySummaryPDF, {
            dateRange, months: [{ month: '2026-11', revenue: 100000, invoiceCount: 2, averageInvoice: 50000 }],
            grandTotal: 100000, invoiceCount: 2
        }]
    ];

    it.each(cases.flatMap(([name, generate, data]) => [['th', name, generate, data], ['en', name, generate, data]]))(
        'renders a %s %s PDF with the embedded Prompt font',
        async (lang, _name, generate, data) => {
            const pdf = await generate(data, lang);
            expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
            expect(pdf.toString('latin1')).toMatch(/Prompt/);
        }
    );
});

describe('Thai PDF text stays extractable', () => {
    const zlib = require('zlib');

    /** The decompressed ToUnicode CMaps of a PDF buffer. */
    const toUnicodeMaps = (pdf) => {
        const raw = pdf.toString('latin1');
        const maps = [];
        const streamPattern = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
        let match;
        while ((match = streamPattern.exec(raw)) !== null) {
            try {
                const text = zlib.inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1');
                if (text.includes('beginbfrange')) maps.push(text);
            } catch {
                // not a deflated stream (or a font program): ignore
            }
        }
        return maps;
    };

    it('maps every embedded glyph to text, even after sara am (ำ) shares the sara aa (า) glyph', async () => {
        const pdf = await generateDailyCollectionsPDF({
            dateRange: { startDate: '2026-11-01', endDate: '2026-11-30' },
            // ำ appears before any standalone า in the document (title "รายงานยอดรับชำระ...")
            collections: [{ date: '2026-11-02', invoiceNumber: 'INV-1', patientName: 'น้ำผึ้ง ฝั่งฟ้า', paymentMethod: 'cash', amount: 100 }],
            totalAmount: 100
        }, 'th');
        const maps = toUnicodeMaps(pdf);
        expect(maps.length).toBeGreaterThan(0);
        maps.forEach((map) => {
            expect(map).not.toContain('<>');
            expect(map).toContain('0e32'); // sara aa is mapped
        });
    });
});
