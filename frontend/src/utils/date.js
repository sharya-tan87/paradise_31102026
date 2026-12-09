const pad = (n) => String(n).padStart(2, '0');

/** The clinic runs on Thailand time; "now" and "today" never depend on the device's timezone. */
export const CLINIC_TIME_ZONE = 'Asia/Bangkok';

const clinicPartsFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
});

const clinicParts = (instant) =>
    Object.fromEntries(clinicPartsFormatter.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));

/** Calendar date as YYYY-MM-DD from the Date's own fields (no UTC conversion). */
export const toLocalDateString = (date) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * The clinic's wall clock as a Date: getFullYear() ... getSeconds() return Thailand time
 * whatever the device's timezone is. Use it for "now" in forms and calendars, not for sending instants to the API.
 */
export const clinicNow = (instant = new Date()) => {
    const { year, month, day, hour, minute, second } = clinicParts(instant);
    return new Date(year, month - 1, day, hour, minute, second);
};

/** Clinic calendar date (YYYY-MM-DD) of an instant such as an API timestamp. */
export const toClinicDateString = (instant) => {
    const { year, month, day } = clinicParts(instant);
    return `${year}-${pad(month)}-${pad(day)}`;
};

/** Today's date at the clinic as YYYY-MM-DD. */
export const todayLocal = () => toClinicDateString(new Date());
