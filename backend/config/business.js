/**
 * Business Configuration
 * Clinic facts and business rules. The public Contact page is the source of truth for the clinic's
 * address, phone and opening hours; keep frontend/src/config/business.js in sync with this file.
 */

const intFromEnv = (name, fallback) => {
    const parsed = Number.parseInt(process.env[name], 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

module.exports = {
    // Thailand VAT
    tax: {
        vatRate: parseFloat(process.env.VAT_RATE) || 0.07,
        vatIncludedByDefault: true
    },

    clinic: {
        name: process.env.CLINIC_NAME || 'Paradise Dental Clinic',
        address: process.env.CLINIC_ADDRESS || '63/1-2 Soi 4, Thetsaban 3 Rd., Thang Kwian, Klaeng District, Rayong 21110',
        phone: process.env.CLINIC_PHONE || '088-665-1546',
        email: process.env.CLINIC_EMAIL || 'contact@paradisedental.com',
        // IANA zone used for "today", opening hours and booking windows
        timezone: process.env.CLINIC_TIMEZONE || 'Asia/Bangkok'
    },

    // Tuesday - Sunday 10:00-20:00, closed Monday. Days use Date#getDay(): 0 = Sunday ... 6 = Saturday.
    businessHours: {
        open: '10:00',
        close: '20:00',
        closedDays: [1]
    },

    booking: {
        maxAdvanceMonths: intFromEnv('BOOKING_MAX_MONTHS', 6),
        minAdvanceDays: 1,              // Public requests start from tomorrow (clinic time)
        slotMinutes: intFromEnv('SLOT_DURATION', 30),
        defaultAppointmentMinutes: 60,  // Length of an appointment created from a request without an end time
        notesMaxLength: 500,
        // Fixed service types, from before services were managed in the database. Still accepted
        // for requests (old requests use them; the booking forms fall back to them when the service
        // list cannot be loaded). See services/bookableServices.js.
        serviceTypes: [
            'General Checkup',
            'Teeth Cleaning',
            'Cosmetic Dentistry',
            'Orthodontics',
            'Dental Implants',
            'Other'
        ],
        // Public booking form limit, per client IP
        rateLimit: {
            windowMinutes: intFromEnv('BOOKING_RATE_LIMIT_WINDOW_MINUTES', 15),
            maxRequests: intFromEnv('BOOKING_RATE_LIMIT_MAX', 5)
        }
    },

    security: {
        maxLoginAttempts: intFromEnv('MAX_LOGIN_ATTEMPTS', 5),
        lockoutMinutes: intFromEnv('LOCKOUT_DURATION', 30)
    }
};
