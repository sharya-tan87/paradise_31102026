const { generateDailyCollectionsCSV, generateMonthlySummaryCSV, generatePandLCSV } = require('../../utils/csvGenerator');

const collection = (patientName) => ({
    date: '2026-11-30',
    invoiceNumber: 'INV-2026-00001',
    patientName,
    paymentMethod: 'cash',
    amount: 150050
});

describe('CSV formula injection', () => {
    it.each(['=HYPERLINK("http://evil")', '+1+1', '-2+3', '@SUM(A1)', '\tcmd', '\rcmd'])(
        'prefixes %p with a quote',
        (name) => {
            const csv = generateDailyCollectionsCSV({ collections: [collection(name)], totalAmount: 150050 });
            const quoted = `"'${name.replace(/"/g, '""')}"`;
            expect(csv).toContain(quoted);
        }
    );

    it('leaves ordinary text and Thai names unchanged', () => {
        const csv = generateDailyCollectionsCSV({ collections: [collection('สมชาย ใจดี')], totalAmount: 150050 });
        expect(csv).toContain('"สมชาย ใจดี"');
        expect(csv).toContain('"1500.50"');
    });

    it('does not mangle negative amounts', () => {
        const csv = generatePandLCSV({
            totalRevenue: 1000,
            invoiceCount: 1,
            expensesByCategory: [{ category: 'Rent', amount: 5000 }],
            totalExpenses: 5000,
            netProfit: -4000
        });
        expect(csv).toContain('"-40.00"');
        expect(csv).not.toContain("'-40.00");
    });

    it('starts with a UTF-8 BOM', () => {
        const csv = generateDailyCollectionsCSV({ collections: [], totalAmount: 0 });
        expect(csv.charCodeAt(0)).toBe(0xfeff);
    });
});

describe('report columns', () => {
    it('lists each payment with its method and amount', () => {
        const csv = generateDailyCollectionsCSV({
            collections: [collection('A'), { ...collection('A'), paymentMethod: 'transfer', amount: 2500 }],
            totalAmount: 152550
        });
        const lines = csv.slice(1).split('\n');
        expect(lines[0]).toBe('"Payment Date","Invoice Number","Patient Name","Payment Method","Amount Collected"');
        expect(lines[1]).toBe('"2026-11-30","INV-2026-00001","A","cash","1500.50"');
        expect(lines[2]).toBe('"2026-11-30","INV-2026-00001","A","transfer","25.00"');
        expect(lines[3]).toContain('"TOTAL",,"1525.50"');
    });

    it('takes the monthly grand-total invoice count from the period, not the sum of months', () => {
        const csv = generateMonthlySummaryCSV({
            months: [
                { month: 'Oct 2026', revenue: 10000, invoiceCount: 1, averageInvoice: 10000 },
                { month: 'Nov 2026', revenue: 5000, invoiceCount: 1, averageInvoice: 5000 }
            ],
            grandTotal: 15000,
            invoiceCount: 1
        });
        expect(csv).toContain('"GRAND TOTAL","150.00","1"');
    });
});
