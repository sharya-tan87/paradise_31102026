import { API_ORIGIN } from '../../services/api';
import { toLocalDateString } from '../../utils/date';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})/;
const TIME_24H = /^([01]\d|2[0-3]):([0-5]\d)/;

export const localeFor = (language) => (language === 'th' ? 'th-TH' : 'en-GB');

export const personName = (person) => {
    if (!person) return '';
    const fullName = [person.firstName, person.lastName].filter(Boolean).join(' ');
    return fullName || person.username || '';
};

/** YYYY-MM-DD for a date-only API value, a Date or a timestamp (its local calendar date). */
export const toDateOnly = (value) => {
    if (!value) return '';
    const text = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const date = value instanceof Date ? value : new Date(text);
    return Number.isNaN(date.getTime()) ? '' : toLocalDateString(date);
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
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleString(localeFor(language)) : '-';
};

export const ageInYears = (dateOfBirth) => {
    const birth = parseDateOnly(dateOfBirth);
    if (!birth) return null;
    const today = new Date();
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
