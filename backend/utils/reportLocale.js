/**
 * Language-specific wording for the financial report files (PDF and CSV).
 *
 * Thai ('th', the default) uses Thai labels, Thai month names and Buddhist-era years (CE + 543);
 * English ('en') keeps the original English wording and ISO dates. Report data stays
 * language-neutral (ISO dates, 'YYYY-MM' months, enum values); only the generators call these
 * helpers. Wording follows the staff UI (frontend/src/locales/th.json) so terms match the screens.
 */

const REPORT_LANGUAGES = ['th', 'en'];
const DEFAULT_REPORT_LANGUAGE = 'th';

const BUDDHIST_ERA_OFFSET = 543;

const MONTHS = {
    th: ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
        'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'],
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
};

const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
    'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

const PAYMENT_METHODS = {
    th: { cash: 'เงินสด', card: 'บัตรเครดิต/เดบิต', transfer: 'โอนเงินผ่านธนาคาร', promptpay: 'พร้อมเพย์' },
    en: {}
};

const EXPENSE_CATEGORIES = {
    th: {
        Salaries: 'เงินเดือน',
        Supplies: 'วัสดุสิ้นเปลือง',
        Utilities: 'ค่าสาธารณูปโภค',
        Rent: 'ค่าเช่า',
        Equipment: 'อุปกรณ์',
        Marketing: 'การตลาด',
        Other: 'อื่น ๆ'
    },
    en: {}
};

const LABELS = {
    en: {
        clinicName: null, // config/business.js clinic.name
        period: (start, end) => `Period: ${start} to ${end}`,
        generatedOn: (date, time, timezone, page, pages) =>
            `Generated on ${date} ${time} (${timezone})  ·  Page ${page} of ${pages}`,
        confidential: (clinicName) => `${clinicName} - Confidential`,
        unknownPatient: 'Unknown',
        pAndL: {
            title: 'Profit & Loss Report',
            revenueSection: 'Revenue (payments collected)',
            paymentsCollected: 'Payments collected',
            invoicesWithPayments: (count) => `Invoices with payments in period: ${count}`,
            expensesSection: 'Expenses',
            totalExpenses: 'Total Expenses',
            summarySection: 'Summary',
            netProfit: 'Net Profit',
            csv: {
                category: 'Category',
                description: 'Description',
                amount: 'Amount',
                revenue: 'Revenue',
                expenses: 'Expenses',
                summary: 'Summary',
                invoicesWithPayments: 'Invoices with payments'
            }
        },
        dailyCollections: {
            title: 'Daily Collections Report',
            date: 'Payment Date',
            invoice: 'Invoice #',
            patient: 'Patient',
            method: 'Method',
            collected: 'Collected',
            total: 'Total Collections',
            csv: {
                date: 'Payment Date',
                invoice: 'Invoice Number',
                patient: 'Patient Name',
                method: 'Payment Method',
                amount: 'Amount Collected',
                total: 'TOTAL'
            }
        },
        monthlySummary: {
            title: 'Monthly Collections Summary',
            month: 'Month',
            collected: 'Collected',
            invoices: 'Invoices',
            average: 'Average per Invoice',
            grandTotal: 'Grand Total',
            csv: {
                month: 'Month',
                collected: 'Collected',
                invoices: 'Invoices',
                average: 'Average per Invoice',
                grandTotal: 'GRAND TOTAL'
            }
        }
    },
    th: {
        clinicName: process.env.CLINIC_NAME_TH || 'คลินิกทันตกรรมพาราไดซ์',
        period: (start, end) => `ช่วงเวลา: ${start} ถึง ${end}`,
        generatedOn: (date, time, _timezone, page, pages) =>
            `จัดทำเมื่อ ${date} เวลา ${time} น.  ·  หน้า ${page} จาก ${pages}`,
        confidential: (clinicName) => `${clinicName} - เอกสารลับ`,
        unknownPatient: 'ไม่ทราบชื่อ',
        pAndL: {
            title: 'งบกำไรขาดทุน',
            revenueSection: 'รายรับ (ยอดรับชำระ)',
            paymentsCollected: 'ยอดรับชำระ',
            invoicesWithPayments: (count) => `จำนวนใบแจ้งหนี้ที่มีการชำระในช่วงเวลานี้: ${count} ใบ`,
            expensesSection: 'ค่าใช้จ่าย',
            totalExpenses: 'ค่าใช้จ่ายรวม',
            summarySection: 'สรุป',
            netProfit: 'กำไรสุทธิ',
            csv: {
                category: 'หมวด',
                description: 'รายการ',
                amount: 'จำนวน (บาท)',
                revenue: 'รายรับ',
                expenses: 'ค่าใช้จ่าย',
                summary: 'สรุป',
                invoicesWithPayments: 'จำนวนใบแจ้งหนี้ที่มีการชำระ (ใบ)'
            }
        },
        dailyCollections: {
            title: 'รายงานยอดรับชำระรายวัน',
            date: 'วันที่ชำระ',
            invoice: 'เลขที่ใบแจ้งหนี้',
            patient: 'คนไข้',
            method: 'วิธีชำระ',
            collected: 'ยอดรับชำระ',
            total: 'ยอดรับชำระรวม',
            csv: {
                date: 'วันที่ชำระ',
                invoice: 'เลขที่ใบแจ้งหนี้',
                patient: 'ชื่อคนไข้',
                method: 'วิธีชำระ',
                amount: 'ยอดรับชำระ (บาท)',
                total: 'รวมทั้งสิ้น'
            }
        },
        monthlySummary: {
            title: 'สรุปยอดรับชำระรายเดือน',
            month: 'เดือน',
            collected: 'ยอดรับชำระ',
            invoices: 'จำนวนใบแจ้งหนี้',
            average: 'เฉลี่ยต่อใบแจ้งหนี้',
            grandTotal: 'รวมทั้งสิ้น',
            csv: {
                month: 'เดือน',
                collected: 'ยอดรับชำระ (บาท)',
                invoices: 'จำนวนใบแจ้งหนี้',
                average: 'เฉลี่ยต่อใบแจ้งหนี้ (บาท)',
                grandTotal: 'รวมทั้งสิ้น'
            }
        }
    }
};

const resolveLanguage = (lang) => (REPORT_LANGUAGES.includes(lang) ? lang : DEFAULT_REPORT_LANGUAGE);

/** Wording for one language (unknown values fall back to Thai). */
const labelsFor = (lang) => LABELS[resolveLanguage(lang)];

/** 'YYYY-MM' -> 'พฤศจิกายน 2569' (th) or 'Nov 2026' (en). */
const formatMonth = (yearMonth, lang) => {
    const [year, month] = yearMonth.split('-').map(Number);
    const language = resolveLanguage(lang);
    const displayYear = language === 'th' ? year + BUDDHIST_ERA_OFFSET : year;
    return `${MONTHS[language][month - 1]} ${displayYear}`;
};

/** 'YYYY-MM-DD' -> '30 พ.ย. 2569' (th); English keeps the ISO date. */
const formatDate = (isoDate, lang) => {
    if (resolveLanguage(lang) !== 'th' || !isoDate) {
        return isoDate;
    }
    const [year, month, day] = isoDate.split('-').map(Number);
    return `${day} ${THAI_MONTHS_SHORT[month - 1]} ${year + BUDDHIST_ERA_OFFSET}`;
};

/** Payment method enum value -> display label (English shows the stored value, as before). */
const paymentMethodLabel = (method, lang) => PAYMENT_METHODS[resolveLanguage(lang)][method] || method;

/** Expense category enum value -> display label. */
const expenseCategoryLabel = (category, lang) =>
    EXPENSE_CATEGORIES[resolveLanguage(lang)][category] || category;

module.exports = {
    REPORT_LANGUAGES,
    DEFAULT_REPORT_LANGUAGE,
    labelsFor,
    formatMonth,
    formatDate,
    paymentMethodLabel,
    expenseCategoryLabel
};
