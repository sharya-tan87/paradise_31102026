// Thai phone numbers: mobile = 10 digits, landline = 9 digits, dashes optional
const THAI_PHONE_PATTERN = /^0\d{8,9}$/;

export const toPhoneDigits = (value = '') => value.replace(/\D/g, '');

export const isValidThaiPhone = (value) =>
    /^[\d-]+$/.test(value) && THAI_PHONE_PATTERN.test(toPhoneDigits(value));

/** Formats while typing: 02-XXX-XXXX for Bangkok landlines, otherwise 0XX-XXX-XXXX. */
export const formatThaiPhone = (value) => {
    const digits = toPhoneDigits(value).slice(0, 10);
    if (digits.startsWith('02')) {
        return [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5)].filter(Boolean).join('-');
    }
    return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)].filter(Boolean).join('-');
};
