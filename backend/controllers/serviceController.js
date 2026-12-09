const Joi = require('joi');
const { Service, DentistService, Sequelize } = require('../models');
const logger = require('../utils/logger');
const { recordAudit, snapshot } = require('../services/auditService');
const { validateInput, conflict, notFound, sendError } = require('../services/errors');

const { Op } = Sequelize;

const CATEGORIES = [
    { value: 'general', label: 'General Dentistry', labelTh: 'ทันตกรรมทั่วไป' },
    { value: 'cosmetic', label: 'Cosmetic Dentistry', labelTh: 'ทันตกรรมเพื่อความงาม' },
    { value: 'orthodontics', label: 'Orthodontics', labelTh: 'ทันตกรรมจัดฟัน' },
    { value: 'surgical', label: 'Oral Surgery', labelTh: 'ศัลยกรรมช่องปาก' },
    { value: 'preventive', label: 'Preventive Care', labelTh: 'ทันตกรรมป้องกัน' },
    { value: 'restorative', label: 'Restorative Dentistry', labelTh: 'ทันตกรรมบูรณะ' },
    { value: 'pediatric', label: 'Pediatric Dentistry', labelTh: 'ทันตกรรมเด็ก' }
];
const CATEGORY_VALUES = CATEGORIES.map((category) => category.value);

// What the public website and booking forms may see: names, descriptions, category and length.
// Prices and internal fields (active flag, sort order, timestamps) are not published.
const PUBLIC_ATTRIBUTES = ['id', 'name', 'nameTh', 'description', 'descriptionTh', 'category', 'duration'];

// Joi's .precision(2) silently rounds when values are converted (10.999 would be stored as 11.00);
// a price finer than one satang is rejected instead, so the stored price is always what was typed.
const price = Joi.number().min(0).max(99999999.99)
    .custom((value, helpers) => (Math.round(value * 100) / 100 === value ? value : helpers.error('number.precision', { limit: 2 })));

const fields = {
    name: Joi.string().trim().min(1).max(100),
    nameTh: Joi.string().trim().max(100).allow(null, ''),
    description: Joi.string().trim().max(2000).allow(null, ''),
    descriptionTh: Joi.string().trim().max(2000).allow(null, ''),
    category: Joi.string().valid(...CATEGORY_VALUES),
    basePrice: price.allow(null),
    duration: Joi.number().integer().min(5).max(480),
    active: Joi.boolean(),
    sortOrder: Joi.number().integer().min(0).max(10000)
};

const createServiceSchema = Joi.object({ ...fields, name: fields.name.required() });
const updateServiceSchema = Joi.object(fields).min(1)
    .messages({ 'object.min': 'Provide at least one field to update' });

const listQuerySchema = Joi.object({
    category: Joi.string().valid('all', ...CATEGORY_VALUES),
    active: Joi.boolean().truthy('true').falsy('false'),
    search: Joi.string().trim().max(100).allow('')
});

const escapeLike = (value) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

const assertUniqueName = async (name, excludeId) => {
    const where = { name };
    if (excludeId) {
        where.id = { [Op.ne]: excludeId };
    }
    if (await Service.findOne({ where, attributes: ['id'] })) {
        throw conflict('Service with this name already exists');
    }
};

const findServiceOrThrow = async (id) => {
    const service = await Service.findByPk(id);
    if (!service) {
        throw notFound('Service not found');
    }
    return service;
};

const ORDER = [['sortOrder', 'ASC'], ['name', 'ASC']];

// GET /api/services/public — active services only, for the public site and booking form
exports.getPublicServices = async (req, res) => {
    try {
        const services = await Service.findAll({ where: { active: true }, attributes: PUBLIC_ATTRIBUTES, order: ORDER });
        res.json(services);
    } catch (error) {
        sendError(res, error, 'Failed to fetch services');
    }
};

// GET /api/services?category=&active=&search=
exports.getAllServices = async (req, res) => {
    try {
        const { category, active, search } = validateInput(listQuerySchema, req.query);
        const where = {};
        if (category && category !== 'all') {
            where.category = category;
        }
        if (active !== undefined) {
            where.active = active;
        }
        if (search) {
            const pattern = `%${escapeLike(search)}%`;
            where[Op.or] = [{ name: { [Op.like]: pattern } }, { nameTh: { [Op.like]: pattern } }];
        }

        const services = await Service.findAll({ where, order: ORDER });
        res.json(services);
    } catch (error) {
        sendError(res, error, 'Failed to fetch services');
    }
};

exports.getServiceById = async (req, res) => {
    try {
        res.json(await findServiceOrThrow(req.params.id));
    } catch (error) {
        sendError(res, error, 'Failed to fetch service', { id: req.params.id });
    }
};

exports.createService = async (req, res) => {
    try {
        const value = validateInput(createServiceSchema, req.body);
        await assertUniqueName(value.name);

        const service = await Service.create(value);

        logger.info('Service created', { id: service.id, userId: req.user.userId });
        recordAudit(req, { action: 'CREATE', entityType: 'service', entityId: service.id, after: service });
        res.status(201).json(service);
    } catch (error) {
        sendError(res, error, 'Failed to create service');
    }
};

exports.updateService = async (req, res) => {
    try {
        const changes = validateInput(updateServiceSchema, req.body);
        const service = await findServiceOrThrow(req.params.id);
        if (changes.name) {
            await assertUniqueName(changes.name, service.id);
        }

        const before = snapshot(service);
        await service.update(changes);

        logger.info('Service updated', { id: service.id, userId: req.user.userId, fields: Object.keys(changes) });
        recordAudit(req, { action: 'UPDATE', entityType: 'service', entityId: service.id, before, after: service });
        res.json(service);
    } catch (error) {
        sendError(res, error, 'Failed to update service', { id: req.params.id });
    }
};

// A service offered by any dentist profile cannot be deleted; deactivate it instead.
exports.deleteService = async (req, res) => {
    try {
        const service = await findServiceOrThrow(req.params.id);
        const usage = await DentistService.count({ where: { serviceId: service.id } });
        if (usage > 0) {
            throw conflict(`This service is offered by ${usage} dentist profile(s). Deactivate it instead of deleting it.`);
        }

        await service.destroy();

        logger.info('Service deleted', { id: service.id, userId: req.user.userId });
        recordAudit(req, { action: 'DELETE', entityType: 'service', entityId: service.id, before: service, fields: ['name', 'category'] });
        res.json({ success: true, message: 'Service deleted successfully' });
    } catch (error) {
        sendError(res, error, 'Failed to delete service', { id: req.params.id });
    }
};

exports.toggleServiceStatus = async (req, res) => {
    try {
        const service = await findServiceOrThrow(req.params.id);
        await service.update({ active: !service.active });

        logger.info('Service status toggled', { id: service.id, active: service.active, userId: req.user.userId });
        recordAudit(req, { action: 'STATUS_TOGGLE', entityType: 'service', entityId: service.id, before: { active: !service.active }, after: { active: service.active } });
        res.json(service);
    } catch (error) {
        sendError(res, error, 'Failed to toggle service status', { id: req.params.id });
    }
};

exports.getCategories = (req, res) => {
    res.json(CATEGORIES);
};
