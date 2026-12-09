const Joi = require('joi');
const { DentistProfile, DentistService, Service, User, sequelize, Sequelize } = require('../models');
const logger = require('../utils/logger');
const { recordAudit } = require('../services/auditService');
const { dateOnly, time24h } = require('../utils/validation');
const { validateInput, badRequest, forbidden, notFound, sendError } = require('../services/errors');
const { USER_PUBLIC_ATTRIBUTES } = require('../services/appointmentService');
const { toMinutes } = require('../services/clinicCalendar');
const { storeImage, removeStoredImage } = require('../middleware/upload');

const { Op } = Sequelize;

const IMAGE_FOLDER = 'dentist-profiles';
const PROFILE_MANAGERS = ['admin', 'manager'];

const SPECIALIZATIONS = [
    { value: 'general_dentistry', label: 'General Dentistry', labelTh: 'ทันตกรรมทั่วไป' },
    { value: 'orthodontics', label: 'Orthodontics', labelTh: 'ทันตกรรมจัดฟัน' },
    { value: 'periodontics', label: 'Periodontics', labelTh: 'ปริทันตวิทยา' },
    { value: 'endodontics', label: 'Endodontics', labelTh: 'วิทยาเอ็นโดดอนต์' },
    { value: 'prosthodontics', label: 'Prosthodontics', labelTh: 'ทันตกรรมประดิษฐ์' },
    { value: 'oral_surgery', label: 'Oral Surgery', labelTh: 'ศัลยกรรมช่องปาก' },
    { value: 'pediatric_dentistry', label: 'Pediatric Dentistry', labelTh: 'ทันตกรรมเด็ก' },
    { value: 'cosmetic_dentistry', label: 'Cosmetic Dentistry', labelTh: 'ทันตกรรมเพื่อความงาม' },
    { value: 'implantology', label: 'Implantology', labelTh: 'รากฟันเทียม' },
    { value: 'oral_pathology', label: 'Oral Pathology', labelTh: 'พยาธิวิทยาช่องปาก' }
];

// Multipart forms send arrays/objects as JSON strings.
const JSON_FIELDS = ['specializations', 'certificates', 'education', 'availableDays', 'workingHours', 'serviceIds'];

const text = (max) => Joi.string().trim().max(max).allow(null, '');
const uuid = Joi.string().guid();
// Not .precision(2): with conversion on it silently rounds (10.999 -> 11.00) instead of rejecting.
const money = Joi.number().min(0).max(99999999.99)
    .custom((value, helpers) => (Math.round(value * 100) / 100 === value ? value : helpers.error('number.precision', { limit: 2 })));

const workingHours = Joi.object({
    start: time24h.required(),
    end: time24h.required()
}).custom((value, helpers) => (toMinutes(value.end) > toMinutes(value.start) ? value : helpers.error('hours.order')))
    .messages({ 'hours.order': 'workingHours.end must be after workingHours.start' });

const profileSchema = Joi.object({
    licenseNumber: text(50),
    specializations: Joi.array().items(Joi.string().valid(...SPECIALIZATIONS.map((s) => s.value))).unique().max(20),
    certificates: Joi.array().items(Joi.object({
        name: text(200),
        issuedBy: text(200),
        issuedDate: dateOnly.allow(null, ''),
        expiryDate: dateOnly.allow(null, '')
    })).max(50),
    education: Joi.array().items(Joi.object({
        degree: text(200),
        institution: text(200),
        year: Joi.number().integer().min(1900).max(2100).allow(null, '')
    })).max(50),
    experience: text(5000),
    bio: text(5000),
    bioTh: text(5000),
    consultationFee: money.allow(null),
    availableDays: Joi.array().items(Joi.number().integer().min(0).max(6)).unique(),
    workingHours,
    serviceIds: Joi.array().items(uuid).unique()
});

const servicesSchema = Joi.object({
    serviceIds: Joi.array().items(uuid).unique().required(),
    customPrices: Joi.object().pattern(uuid, money.allow(null))
});

const PROFILE_DEFAULTS = {
    specializations: [],
    certificates: [],
    education: [],
    availableDays: [2, 3, 4, 5, 6, 0],
    workingHours: { start: '10:00', end: '20:00' }
};

const profileIncludes = () => [
    { model: User, as: 'user', attributes: USER_PUBLIC_ATTRIBUTES },
    { model: Service, as: 'services', through: { attributes: ['customPrice'] } }
];

const loadProfile = (where, transaction) =>
    DentistProfile.findOne({ where, include: profileIncludes(), transaction });

/** Turns multipart string values into their JSON types; an empty consultationFee clears it. */
const parseMultipartBody = (body) => {
    const parsed = { ...body };
    if (parsed.consultationFee === '') {
        parsed.consultationFee = null;
    }
    const details = [];
    JSON_FIELDS.forEach((field) => {
        if (typeof parsed[field] !== 'string') {
            return;
        }
        try {
            parsed[field] = JSON.parse(parsed[field]);
        } catch {
            details.push({ field, message: `${field} must be valid JSON` });
        }
    });
    if (details.length) {
        throw badRequest('Validation failed', details);
    }
    return parsed;
};

const assertServicesExist = async (serviceIds, transaction) => {
    if (!serviceIds.length) {
        return;
    }
    const found = await Service.count({ where: { id: { [Op.in]: serviceIds } }, transaction });
    if (found !== serviceIds.length) {
        throw badRequest('Validation failed', [{ field: 'serviceIds', message: 'One or more services do not exist' }]);
    }
};

const replaceServices = async (profileId, serviceIds, customPrices, transaction) => {
    await assertServicesExist(serviceIds, transaction);
    await DentistService.destroy({ where: { dentistProfileId: profileId }, transaction });
    await DentistService.bulkCreate(
        serviceIds.map((serviceId) => ({
            dentistProfileId: profileId,
            serviceId,
            customPrice: customPrices?.[serviceId] ?? null
        })),
        { transaction }
    );
};

const canManageProfileOf = (user, ownerUserId) =>
    PROFILE_MANAGERS.includes(user.role) || (user.role === 'dentist' && user.userId === ownerUserId);

/**
 * Route guard for /user/:userId writes: admin, manager, or the dentist who owns the profile.
 * Runs before the upload middleware so nothing is buffered for an unauthorized caller.
 */
exports.requireProfileOwnerOrManager = (req, res, next) => {
    if (canManageProfileOf(req.user, req.params.userId)) {
        return next();
    }
    return res.status(403).json({ success: false, message: 'You can only edit your own dentist profile' });
};

/**
 * Roles shown on the public "Meet our team" section, in display order. Only doctors appear:
 * every active dentist (with or without a dentist profile, so patients can always see who they can
 * book), plus a manager/admin (owner) only when they also have a dentist profile. Staff and
 * patients are never shown.
 */
const PUBLIC_TEAM_ROLES = ['admin', 'manager', 'dentist'];
const PUBLIC_PROFILE_ATTRIBUTES = ['id', 'specializations', 'bio', 'bioTh', 'imagePath'];
const PUBLIC_USER_ATTRIBUTES = ['id', 'firstName', 'lastName', 'role', 'active', 'imagePath'];

/** JSON columns may come back from MariaDB as text; always yields an array of strings. */
const toStringArray = (value) => {
    let parsed = value;
    if (typeof parsed === 'string') {
        try {
            parsed = JSON.parse(parsed);
        } catch {
            return [];
        }
    }
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
};

const toPublicTeamMember = (profile) => ({
    id: profile.id,
    firstName: profile.user.firstName,
    lastName: profile.user.lastName,
    role: profile.user.role,
    specializations: toStringArray(profile.specializations),
    bio: profile.bio || null,
    bioTh: profile.bioTh || null,
    imagePath: profile.imagePath || profile.user.imagePath || null
});

const compareTeamMembers = (a, b) =>
    PUBLIC_TEAM_ROLES.indexOf(a.role) - PUBLIC_TEAM_ROLES.indexOf(b.role)
    || (a.firstName || '').localeCompare(b.firstName || '');

/**
 * GET /api/dentist-profiles/public  (no authentication: public website "Meet our team").
 * Returns only whitelisted, non-sensitive fields for active doctors.
 */
exports.getPublicDentistProfiles = async (req, res) => {
    try {
        const profiles = await DentistProfile.findAll({
            attributes: PUBLIC_PROFILE_ATTRIBUTES,
            include: [{
                model: User,
                as: 'user',
                attributes: PUBLIC_USER_ATTRIBUTES,
                required: true,
                where: { role: { [Op.in]: PUBLIC_TEAM_ROLES }, active: true }
            }],
            order: [[{ model: User, as: 'user' }, 'firstName', 'ASC']]
        });

        // Dentists who have not filled in a profile yet are still listed (name and photo only).
        const dentists = await User.findAll({
            attributes: PUBLIC_USER_ATTRIBUTES,
            where: { role: 'dentist', active: true }
        });
        const withProfile = new Set(profiles.map((profile) => profile.user && profile.user.id));

        // Re-checked in code so a query change can never expose staff or inactive accounts.
        const team = [
            ...profiles
                .filter((profile) => profile.user && profile.user.active && PUBLIC_TEAM_ROLES.includes(profile.user.role))
                .map(toPublicTeamMember),
            ...dentists
                .filter((user) => user.active && user.role === 'dentist' && !withProfile.has(user.id))
                .map((user) => ({
                    id: user.id,
                    firstName: user.firstName,
                    lastName: user.lastName,
                    role: user.role,
                    specializations: [],
                    bio: null,
                    bioTh: null,
                    imagePath: user.imagePath || null
                }))
        ]
            // A card without a name is useless to the public; skip accounts with no name set.
            .filter((member) => `${member.firstName || ''}${member.lastName || ''}`.trim())
            .sort(compareTeamMembers);

        res.json(team);
    } catch (error) {
        sendError(res, error, 'Failed to fetch team');
    }
};

exports.getAllDentistProfiles = async (req, res) => {
    try {
        const profiles = await DentistProfile.findAll({ include: profileIncludes() });
        res.json(profiles);
    } catch (error) {
        sendError(res, error, 'Failed to fetch dentist profiles');
    }
};

exports.getDentistProfileByUserId = async (req, res) => {
    try {
        const profile = await loadProfile({ userId: req.params.userId });
        if (!profile) {
            throw notFound('Dentist profile not found');
        }
        res.json(profile);
    } catch (error) {
        sendError(res, error, 'Failed to fetch dentist profile', { userId: req.params.userId });
    }
};

exports.getDentistProfileById = async (req, res) => {
    try {
        const profile = await loadProfile({ id: req.params.id });
        if (!profile) {
            throw notFound('Dentist profile not found');
        }
        res.json(profile);
    } catch (error) {
        sendError(res, error, 'Failed to fetch dentist profile', { id: req.params.id });
    }
};

/**
 * PUT /api/dentist-profiles/user/:userId (multipart; optional `image`).
 * Creates the profile with defaults, or updates only the fields sent.
 */
exports.upsertDentistProfile = async (req, res) => {
    const { userId } = req.params;
    let newImagePath = null;
    try {
        const { serviceIds, ...fields } = validateInput(profileSchema, parseMultipartBody(req.body), { stripUnknown: true });

        const user = await User.findByPk(userId, { attributes: ['id', 'role'] });
        if (!user) {
            throw notFound('User not found');
        }
        // Managers and owners (admin) who practise as doctors may also hold a dentist profile.
        if (!['dentist', 'manager', 'admin'].includes(user.role)) {
            throw badRequest('User is not a dentist');
        }

        if (req.file) {
            newImagePath = await storeImage(req.file, IMAGE_FOLDER);
            fields.imagePath = newImagePath;
        }

        const { profile, previousImagePath } = await sequelize.transaction(async (transaction) => {
            const existing = await DentistProfile.findOne({ where: { userId }, transaction, lock: transaction.LOCK.UPDATE });
            const previous = existing ? existing.imagePath : null;
            const saved = existing
                ? await existing.update(fields, { transaction })
                : await DentistProfile.create({ ...PROFILE_DEFAULTS, ...fields, userId }, { transaction });
            if (serviceIds) {
                await replaceServices(saved.id, serviceIds, null, transaction);
            }
            return { profile: saved, previousImagePath: previous };
        });

        if (newImagePath && previousImagePath && previousImagePath !== newImagePath) {
            await removeStoredImage(previousImagePath, IMAGE_FOLDER).catch((error) => {
                logger.warn('Failed to remove replaced dentist image', { profileId: profile.id, error: error.message });
            });
        }

        logger.info('Dentist profile saved', { profileId: profile.id, userId: req.user.userId });
        recordAudit(req, { action: 'UPDATE', entityType: 'dentist_profile', entityId: profile.id, after: fields, fields: [...Object.keys(fields), ...(serviceIds ? ['serviceIds'] : [])], metadata: { dentistUserId: userId } });
        res.json(await loadProfile({ id: profile.id }));
    } catch (error) {
        if (newImagePath) {
            await removeStoredImage(newImagePath, IMAGE_FOLDER).catch((cleanupError) => {
                logger.warn('Failed to remove unsaved dentist image', { error: cleanupError.message });
            });
        }
        sendError(res, error, 'Failed to save dentist profile', { userId });
    }
};

/**
 * PUT /api/dentist-profiles/:id/services  Body: { serviceIds: uuid[], customPrices?: { [serviceId]: number } }
 */
exports.updateDentistServices = async (req, res) => {
    try {
        const { serviceIds, customPrices } = validateInput(servicesSchema, req.body);

        const profile = await sequelize.transaction(async (transaction) => {
            const existing = await DentistProfile.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!existing) {
                throw notFound('Dentist profile not found');
            }
            if (!canManageProfileOf(req.user, existing.userId)) {
                throw forbidden('You can only edit your own dentist profile');
            }
            await replaceServices(existing.id, serviceIds, customPrices, transaction);
            return existing;
        });

        logger.info('Dentist services updated', { profileId: profile.id, userId: req.user.userId });
        recordAudit(req, { action: 'UPDATE', entityType: 'dentist_profile', entityId: profile.id, fields: ['serviceIds'], metadata: { serviceCount: serviceIds.length } });
        res.json(await loadProfile({ id: profile.id }));
    } catch (error) {
        sendError(res, error, 'Failed to update dentist services', { id: req.params.id });
    }
};

exports.deleteDentistProfile = async (req, res) => {
    try {
        const imagePath = await sequelize.transaction(async (transaction) => {
            const profile = await DentistProfile.findByPk(req.params.id, { transaction });
            if (!profile) {
                throw notFound('Dentist profile not found');
            }
            await DentistService.destroy({ where: { dentistProfileId: profile.id }, transaction });
            await profile.destroy({ transaction });
            return profile.imagePath;
        });

        await removeStoredImage(imagePath, IMAGE_FOLDER).catch((error) => {
            logger.warn('Failed to remove dentist image', { id: req.params.id, error: error.message });
        });

        logger.info('Dentist profile deleted', { id: req.params.id, userId: req.user.userId });
        recordAudit(req, { action: 'DELETE', entityType: 'dentist_profile', entityId: req.params.id });
        res.json({ success: true, message: 'Dentist profile deleted successfully' });
    } catch (error) {
        sendError(res, error, 'Failed to delete dentist profile', { id: req.params.id });
    }
};

exports.getSpecializations = (req, res) => {
    res.json(SPECIALIZATIONS);
};
