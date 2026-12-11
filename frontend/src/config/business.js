/**
 * Business Configuration (Frontend)
 * Source of truth for clinic facts shown to users. Keep in sync with backend/config/business.js.
 */

const config = {
    clinic: {
        name: 'Paradise Dental Clinic',
        nameThai: 'พาราไดซ์ เด็นทัล คลินิก',
        address: '63/1-2 Soi 4, Thetsaban 3 Rd., Thang Kwian, Klaeng District, Rayong 21110',
        addressThai: '63/1-2 ซอย 4 ถ.เทศบาล 3 ต.ทางเกวียน อ.แกลง จ.ระยอง 21110',
        phone: '088-665-1546',
        // International format so the link also works from abroad and from LINE/Google; the display format above is unchanged
        phoneInternational: '+66886651546',
        phoneHref: 'tel:+66886651546',
        // Structured form of the address above, for schema.org markup (Thai strings stay in `address`/`addressThai`)
        addressParts: {
            streetAddress: '63/1-2 Soi 4, Thetsaban 3 Rd., Thang Kwian',
            locality: 'Klaeng',
            region: 'Rayong',
            postalCode: '21110',
            country: 'TH'
        },
        // From the Google Maps embed on the contact page (place "Paradise dental")
        geo: { latitude: 12.775648, longitude: 101.64978 },
        mapUrl: 'https://www.google.com/maps/search/?api=1&query=12.775648%2C101.64978',
        directionsUrl: 'https://www.google.com/maps/dir/?api=1&destination=12.775648%2C101.64978',
        lineUrl: 'https://line.me/ti/p/~paradisedental',
        facebookUrl: 'https://facebook.com/paradisedental'
    },

    booking: {
        maxAdvanceMonths: 6,       // How far in advance patients can book
        minAdvanceDays: 1,         // Public requests start from tomorrow
        slotMinutes: 30,           // Minutes per appointment slot
        notesMaxLength: 500,
        // Values are sent to the API as-is; labels come from booking.services.* in the locale files
        serviceTypes: [
            { value: 'General Checkup', labelKey: 'booking.services.general' },
            { value: 'Teeth Cleaning', labelKey: 'booking.services.cleaning' },
            { value: 'Cosmetic Dentistry', labelKey: 'booking.services.cosmetic' },
            { value: 'Orthodontics', labelKey: 'booking.services.ortho' },
            { value: 'Dental Implants', labelKey: 'booking.services.implants' },
            { value: 'Other', labelKey: 'booking.services.other' }
        ]
    },

    // Tax Configuration (for display purposes)
    tax: {
        vatRate: 0.07,             // 7% VAT
        vatLabel: 'VAT 7%'
    },

    // Tuesday - Sunday 10:00-20:00, closed Monday. Days use Date#getDay(): 0 = Sunday ... 6 = Saturday.
    businessHours: {
        open: '10:00',
        close: '20:00',
        closedDays: [1]
    }
};

/** Start times (HH:mm, 24h) a patient can request: every slot that ends by closing time. */
export const getBookableTimeSlots = () => {
    const toMinutes = (hhmm) => {
        const [h, m] = hhmm.split(':').map(Number);
        return h * 60 + m;
    };
    const { open, close } = config.businessHours;
    const slots = [];
    for (let m = toMinutes(open); m + config.booking.slotMinutes <= toMinutes(close); m += config.booking.slotMinutes) {
        slots.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
    }
    return slots;
};

/** @param {string} dateString YYYY-MM-DD */
export const isClinicClosedOn = (dateString) => {
    const [y, m, d] = dateString.split('-').map(Number);
    return config.businessHours.closedDays.includes(new Date(y, m - 1, d).getDay());
};

export default config;
