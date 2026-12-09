/**
 * Calendar helpers in the clinic's timezone (config/business.js -> clinic.timezone).
 * "Today", "this month" and report periods are clinic-local calendar dates, never UTC dates.
 * Date-only values are plain 'YYYY-MM-DD' strings throughout.
 */
const { clinic } = require('../config/business');

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: clinic.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
});

const offsetFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: clinic.timezone,
    timeZoneName: 'longOffset'
});

const pad2 = (n) => String(n).padStart(2, '0');

const formatDate = (year, month, day) => `${year}-${pad2(month)}-${pad2(day)}`;

/** Current clinic-local date and time: { date: 'YYYY-MM-DD', time: 'HH:mm' }. */
const nowInClinic = (instant = new Date()) => {
    const parts = Object.fromEntries(
        partsFormatter.formatToParts(instant).map(({ type, value }) => [type, value])
    );
    return {
        date: `${parts.year}-${parts.month}-${parts.day}`,
        time: `${parts.hour}:${parts.minute}`
    };
};

const todayInClinic = () => nowInClinic().date;

/** First and last day of the month containing `date`, shifted by `monthOffset` months. */
const monthRange = (date, monthOffset = 0) => {
    const [year, month] = date.split('-').map(Number);
    const first = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
    return {
        start: formatDate(first.getUTCFullYear(), first.getUTCMonth() + 1, 1),
        end: formatDate(last.getUTCFullYear(), last.getUTCMonth() + 1, last.getUTCDate())
    };
};

/** Every calendar month touched by [startDate, endDate], in order, as 'YYYY-MM' keys. */
const monthKeysBetween = (startDate, endDate) => {
    const keys = [];
    let [year, month] = startDate.split('-').map(Number);
    const lastKey = endDate.slice(0, 7);
    for (let key = `${year}-${pad2(month)}`; key <= lastKey; key = `${year}-${pad2(month)}`) {
        keys.push(key);
        month += 1;
        if (month > 12) {
            month = 1;
            year += 1;
        }
    }
    return keys;
};

/** UTC offset of the clinic timezone as '+07:00' (for MySQL CONVERT_TZ and instant conversion). */
const clinicUtcOffset = (instant = new Date()) => {
    const name = offsetFormatter.formatToParts(instant).find((p) => p.type === 'timeZoneName').value;
    return name === 'GMT' ? '+00:00' : name.replace('GMT', '');
};

/** The UTC instant at which the clinic-local calendar day `date` begins. */
const startOfClinicDay = (date) =>
    new Date(`${date}T00:00:00${clinicUtcOffset(new Date(`${date}T12:00:00Z`))}`);

module.exports = {
    nowInClinic,
    todayInClinic,
    monthRange,
    monthKeysBetween,
    clinicUtcOffset,
    startOfClinicDay
};
