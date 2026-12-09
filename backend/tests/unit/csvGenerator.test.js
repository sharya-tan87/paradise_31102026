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
            const csv = generateDailyCollectionsCSV({ collections: [collection(name)], totalAmount: 150050 }, 'en');
            const quoted = `"'${name.replace(/"/g, '""')}"`;
            expect(csv).toContain(quoted);
        }
    );

    it('leaves ordinary text and Thai names unchanged', () => {
        const csv = generateDailyCollectionsCSV({ collections: [collection('สมชาย ใจดี')], totalAmount: 150050 }, 'en');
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
        }, 'en');
        expect(csv).toContain('"-40.00"');
        expect(csv).not.toContain("'-40.00");
    });

    it('starts with a UTF-8 BOM', () => {
        const csv = generateDailyCollectionsCSV({ collections: [], totalAmount: 0 }, 'en');
        expect(csv.charCodeAt(0)).toBe(0xfeff);
    });
});

describe('report columns', () => {
    it('lists each payment with its method and amount', () => {
        const csv = generateDailyCollectionsCSV({
            collections: [collection('A'), { ...collection('A'), paymentMethod: 'transfer', amount: 2500 }],
            totalAmount: 152550
        }, 'en');
        const lines = csv.slice(1).split('\n');
        expect(lines[0]).toBe('"Payment Date","Invoice Number","Patient Name","Payment Method","Amount Collected"');
        expect(lines[1]).toBe('"2026-11-30","INV-2026-00001","A","cash","1500.50"');
        expect(lines[2]).toBe('"2026-11-30","INV-2026-00001","A","transfer","25.00"');
        expect(lines[3]).toContain('"TOTAL",,"1525.50"');
    });

    it('takes the monthly grand-total invoice count from the period, not the sum of months', () => {
        const csv = generateMonthlySummaryCSV({
            months: [
                { month: '2026-10', revenue: 10000, invoiceCount: 1, averageInvoice: 10000 },
                { month: '2026-11', revenue: 5000, invoiceCount: 1, averageInvoice: 5000 }
            ],
            grandTotal: 15000,
            invoiceCount: 1
        }, 'en');
        expect(csv).toContain('"Oct 2026","100.00"');
        expect(csv).toContain('"GRAND TOTAL","150.00","1"');
    });
});

describe('Thai report files (default language)', () => {
    const lines = (csv) => csv.slice(1).split('\n');

    it('uses Thai headers, Thai dates in the Buddhist era and Thai payment methods', () => {
        const csv = generateDailyCollectionsCSV({
            collections: [{ ...collection('สมชาย ใจดี'), paymentMethod: 'promptpay' }, { ...collection(null), date: '2027-01-05' }],
            totalAmount: 300100
        });
        expect(csv.charCodeAt(0)).toBe(0xfeff);
        const [header, first, second, total] = lines(csv);
        expect(header).toBe('"วันที่ชำระ","เลขที่ใบแจ้งหนี้","ชื่อคนไข้","วิธีชำระ","ยอดรับชำระ (บาท)"');
        expect(first).toBe('"30 พ.ย. 2569","INV-2026-00001","สมชาย ใจดี","พร้อมเพย์","1500.50"');
        expect(second).toBe('"5 ม.ค. 2570","INV-2026-00001","ไม่ทราบชื่อ","เงินสด","1500.50"');
        expect(total).toContain('"รวมทั้งสิ้น",,"3001.00"');
    });

    it('names months in Thai with Buddhist-era years', () => {
        const csv = generateMonthlySummaryCSV({
            months: [{ month: '2026-11', revenue: 5000, invoiceCount: 1, averageInvoice: 5000 }],
            grandTotal: 5000,
            invoiceCount: 1
        }, 'th');
        expect(lines(csv)[0]).toBe('"เดือน","ยอดรับชำระ (บาท)","จำนวนใบแจ้งหนี้","เฉลี่ยต่อใบแจ้งหนี้ (บาท)"');
        expect(lines(csv)[1]).toBe('"พฤศจิกายน 2569","50.00","1","50.00"');
    });

    it('translates P&L sections and expense categories', () => {
        const csv = generatePandLCSV({
            totalRevenue: 1000,
            invoiceCount: 1,
            expensesByCategory: [{ category: 'Rent', amount: 5000 }],
            totalExpenses: 5000,
            netProfit: -4000
        }, 'th');
        expect(csv).toContain('"ค่าใช้จ่าย","ค่าเช่า","50.00"');
        expect(csv).toContain('"สรุป","กำไรสุทธิ","-40.00"');
        expect(csv).not.toMatch(/Revenue|Expenses|Net Profit/);
    });
});
