/**
 * Which service names an appointment request may store in `serviceType`.
 *
 * The booking forms offer the clinic's active services (managed by admins in Service Management,
 * served by GET /api/services/public). A request stores the service's English `name` as it was at
 * booking time, so a request stays readable after the service is renamed or deactivated.
 *
 * The six fixed types in config/business.js (booking.serviceTypes, e.g. 'Orthodontics', 'Other')
 * remain accepted: requests made before services were managed use them, and the forms fall back to
 * them when the service list cannot be loaded, so booking never breaks.
 */
const { Op } = require('sequelize');
const { Service } = require('../models');
const { booking } = require('../config/business');

const SERVICE_NAME_MAX_LENGTH = 100; // services.name and appointment_requests.service_type

const legacyByLowerCase = new Map(booking.serviceTypes.map((name) => [name.toLowerCase(), name]));

/**
 * Returns the canonical value to store for `value`: the exact name of an active service (matched
 * ignoring case and surrounding spaces), else the matching fixed legacy type, else null.
 * @param {string} value
 * @returns {Promise<string|null>}
 */
const resolveServiceType = async (value) => {
    const name = typeof value === 'string' ? value.trim() : '';
    if (!name || name.length > SERVICE_NAME_MAX_LENGTH) {
        return null;
    }
    const service = await Service.findOne({
        where: { active: true, name: { [Op.eq]: name } },
        attributes: ['name']
    });
    // MySQL's default collation compares case-insensitively; this check keeps that true elsewhere.
    if (service && service.name.toLowerCase() === name.toLowerCase()) {
        return service.name;
    }
    return legacyByLowerCase.get(name.toLowerCase()) || null;
};

module.exports = {
    SERVICE_NAME_MAX_LENGTH,
    resolveServiceType
};
