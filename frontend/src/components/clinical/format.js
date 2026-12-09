import { API_ORIGIN } from '../../services/api';
import { CLINIC_TIME_ZONE, clinicNow, toClinicDateString, toLocalDateString } from '../../utils/date';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/;
const TIME_24H = /^([01]\d|2[0-3]):([0-5]\d)/;

export const localeFor = (language) => (language === 'th' ? 'th-TH' : 'en-GB');

const TITLE_KEYS = { 'Mr.': 'patientForm.options.mr', 'Ms.': 'patientForm.options.ms', 'Mrs.': 'patientForm.options.mrs', 'Dr.': 'patientForm.options.dr' };

/** Localised patient title (the API stores "Mr."/"Ms."/"Mrs."/"Dr."); unknown values are returned as is. */
export const patientTitle = (title, t) => (TITLE_KEYS[title] ? t(TITLE_KEYS[title]) : title || '');

export const personName = (person) => {
    if (!person) return '';
    const fullName = [person.firstName, person.lastName].filter(Boolean).join(' ');
    return fullName || person.username || '';
};

/** YYYY-MM-DD for a date-only API value, a calendar Date (its own fields) or a timestamp (its date in Thailand). */
export const toDateOnly = (value) => {
    if (!value) return '';
    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : toLocalDateString(value);
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? '' : toClinicDateString(date);
};

/** Parses YYYY-MM-DD as a local date (never through UTC). */
export const parseDateOnly = (value) => {
    const match = toDateOnly(value).match(DATE_ONLY);
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
};

export const formatDate = (value, language, options = { year: 'numeric', month: 'short', day: 'numeric' }) => {
    const date = parseDateOnly(value);
    return date ? date.toLocaleDateString(localeFor(language), options) : '-';
};

export const formatDateTime = (value, language) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleString(localeFor(language), { timeZone: CLINIC_TIME_ZONE }) : '-';
};

export const ageInYears = (dateOfBirth) => {
    const birth = parseDateOnly(dateOfBirth);
    if (!birth) return null;
    const today = clinicNow();
    let age = today.getFullYear() - birth.getFullYear();
    const birthdayPassed =
        today.getMonth() > birth.getMonth() ||
        (today.getMonth() === birth.getMonth() && today.getDate() >= birth.getDate());
    if (!birthdayPassed) age -= 1;
    return age;
};

/** "HH:mm" from "HH:mm", "HH:mm:ss" or a legacy "h:mm AM/PM" value; '' when unparseable. */
export const toTime24h = (value) => {
    const text = String(value || '').trim();
    const meridiem = text.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (meridiem) {
        let hours = Number(meridiem[1]) % 12;
        if (meridiem[3].toUpperCase() === 'PM') hours += 12;
        return `${String(hours).padStart(2, '0')}:${meridiem[2]}`;
    }
    const match = text.match(TIME_24H);
    return match ? `${match[1]}:${match[2]}` : '';
};

/** Adds minutes to an "HH:mm" time, capped at 23:59; '' when the input is not a valid time. */
export const addMinutesToTime = (time, minutes) => {
    const normalized = toTime24h(time);
    if (!normalized) return '';
    const [hours, mins] = normalized.split(':').map(Number);
    const total = Math.min(hours * 60 + mins + minutes, 23 * 60 + 59);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

const MONTH_ABBREVIATIONS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * Short month + year label in the active language for a chart month.
 * Accepts "YYYY-MM" or the server's English "Mon YY" / "Mon YYYY" labels (e.g. "Dec 26");
 * anything else is returned unchanged.
 */
export const formatMonthLabel = (value, language) => {
    const text = String(value ?? '').trim();
    let year;
    let month;
    const iso = text.match(/^(\d{4})-(\d{2})$/);
    const named = text.match(/^([A-Za-z]{3})[a-z]*\.?\s+'?(\d{2}|\d{4})$/);
    if (iso) {
        year = Number(iso[1]);
        month = Number(iso[2]) - 1;
    } else if (named) {
        month = MONTH_ABBREVIATIONS.indexOf(named[1].toLowerCase());
        year = named[2].length === 2 ? 2000 + Number(named[2]) : Number(named[2]);
    }
    if (year === undefined || month < 0 || month > 11) return text;
    return new Date(year, month, 1).toLocaleDateString(localeFor(language), { month: 'short', year: '2-digit' });
};

/** Whole-number count with the active language's digit grouping; invalid values become 0. */
export const formatCount = (value, language) => {
    const number = Number(value);
    return (Number.isFinite(number) ? number : 0).toLocaleString(localeFor(language));
};

export const formatCurrency = (amount, language) => {
    const value = Number(amount);
    const safe = Number.isFinite(value) ? value : 0;
    return `฿${safe.toLocaleString(localeFor(language), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const assetUrl = (path) => (path ? `${API_ORIGIN}${path}` : null);

// Profile photos: the backend accepts jpeg / png / webp up to 5 MB
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
const IMAGE_TYPES = IMAGE_ACCEPT.split(',');
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Returns an i18n key describing why the file is rejected, or null when it is acceptable. */
export const imageFileError = (file) => {
    if (!IMAGE_TYPES.includes(file.type)) return 'profilePhoto.invalidType';
    if (file.size > IMAGE_MAX_BYTES) return 'profilePhoto.tooLarge';
    return null;
};
