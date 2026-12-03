/**
 * Date and time helpers that work on the clinic's local calendar (config/business.js clinic.timezone)
 * using plain 'YYYY-MM-DD' and 'HH:mm' strings, so no value is ever shifted through UTC.
 */
const { clinic } = require('../config/business');

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: clinic.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
});

/** Today's date in the clinic timezone, as 'YYYY-MM-DD'. */
const todayInClinic = (now = new Date()) => dateFormatter.format(now);

const toUtcDate = (dateString) => {
    const [year, month, day] = dateString.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day));
};

const fromUtcDate = (date) => date.toISOString().slice(0, 10);

const addDays = (dateString, days) => {
    const date = toUtcDate(dateString);
    date.setUTCDate(date.getUTCDate() + days);
    return fromUtcDate(date);
};

const addMonths = (dateString, months) => {
    const date = toUtcDate(dateString);
    date.setUTCMonth(date.getUTCMonth() + months);
    return fromUtcDate(date);
};

/** Number of days from `from` to `to` (both 'YYYY-MM-DD'). */
const daysBetween = (from, to) => Math.round((toUtcDate(to) - toUtcDate(from)) / 86400000);

/** Day of week of a 'YYYY-MM-DD' date: 0 = Sunday ... 6 = Saturday. */
const dayOfWeek = (dateString) => toUtcDate(dateString).getUTCDay();

/** Minutes since midnight of 'HH:mm' (also accepts the 'HH:mm:ss' MySQL TIME format). */
const toMinutes = (time) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
};

const fromMinutes = (total) =>
    `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

module.exports = {
    todayInClinic,
    addDays,
    addMonths,
    daysBetween,
    dayOfWeek,
    toMinutes,
    fromMinutes
};
