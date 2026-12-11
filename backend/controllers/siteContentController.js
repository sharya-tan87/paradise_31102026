const Joi = require('joi');
const { Promotion, Testimonial, sequelize } = require('../models');
const logger = require('../utils/logger');
const { recordAudit, snapshot } = require('../services/auditService');
const { validateInput, notFound, sendError } = require('../services/errors');

/**
 * Website content the clinic maintains itself: the home page's promotional packages and patient
 * testimonials. Two resources with the same life cycle (create, edit, publish/unpublish, reorder,
 * delete), so both sets of handlers are built by `resourceHandlers` below.
 *
 * Every text field is PLAIN TEXT: control characters are rejected, nothing is interpreted as
 * markup here and the website renders the values as text nodes only.
 */

// Single-line text: no control characters (tabs, line breaks, NUL ...).
const SINGLE_LINE = /^[^\u0000-\u001F\u007F]*$/;
// Multi-line text: line breaks allowed, other control characters are not.
const MULTI_LINE = /^[^\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]*$/;
const MAX_ITEM_LINES = 8;

const line = (max) => Joi.string().trim().max(max).pattern(SINGLE_LINE)
    .messages({ 'string.pattern.base': '{{#label}} must be plain text on one line' });
const optionalLine = (max) => line(max).allow(null, '');

// One included item per line; blank lines are dropped and Windows line endings normalised.
const itemLines = Joi.string().max(600).pattern(MULTI_LINE)
    .custom((value, helpers) => {
        const lines = value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
        if (lines.length > MAX_ITEM_LINES) return helpers.error('items.tooMany', { limit: MAX_ITEM_LINES });
        return lines.join('\n');
    })
    .messages({
        'string.pattern.base': '{{#label}} must be plain text',
        'items.tooMany': '{{#label}} must have at most {{#limit}} lines'
    })
    .allow(null, '');

// Joi's .precision(2) silently rounds when values are converted; a price finer than one satang is
// rejected instead, so the stored price is always what was typed (same rule as procedures).
const price = Joi.number().min(0).max(99999999.99)
    .custom((value, helpers) => (Math.round(value * 100) / 100 === value ? value : helpers.error('number.precision', { limit: 2 })))
    .allow(null);

const sortOrder = Joi.number().integer().min(0).max(100000);

const promotionFields = {
    icon: Joi.string().valid(...Promotion.ICONS),
    featured: Joi.boolean(),
    badgeTh: optionalLine(60),
    badgeEn: optionalLine(60),
    titleTh: line(120).min(1),
    titleEn: optionalLine(120),
    itemsTh: itemLines,
    itemsEn: itemLines,
    priceLabelTh: optionalLine(60),
    priceLabelEn: optionalLine(60),
    priceAmount: price,
    highlightTh: optionalLine(80),
    highlightEn: optionalLine(80),
    finePrintTh: optionalLine(200),
    finePrintEn: optionalLine(200),
    published: Joi.boolean(),
    sortOrder
};

const testimonialFields = {
    authorNameTh: line(80).min(1),
    authorNameEn: optionalLine(80),
    serviceTh: optionalLine(100),
    serviceEn: optionalLine(100),
    quoteTh: line(600).min(1),
    quoteEn: optionalLine(600),
    rating: Joi.number().integer().min(1).max(5).allow(null),
    published: Joi.boolean(),
    sortOrder
};

const reorderSchema = Joi.object({
    ids: Joi.array().items(Joi.string().guid()).min(1).max(500).unique().required()
});
const idSchema = Joi.string().guid().required();

const ORDER = [['sortOrder', 'ASC'], ['created_at', 'ASC']];
// The website gets only what it shows: no bookkeeping columns, no unpublished rows.
const hidden = new Set(['published', 'sortOrder', 'created_at', 'updated_at']);

const RESOURCES = {
    promotion: {
        model: Promotion,
        entityType: 'promotion',
        label: 'Promotion',
        plural: 'promotions',
        fields: promotionFields,
        required: ['titleTh'],
        // Named in the audit entry of a deletion, so the log says what was removed.
        nameFields: ['titleTh', 'titleEn']
    },
    testimonial: {
        model: Testimonial,
        entityType: 'testimonial',
        label: 'Testimonial',
        plural: 'testimonials',
        fields: testimonialFields,
        required: ['authorNameTh', 'quoteTh'],
        nameFields: ['authorNameTh', 'serviceTh']
    }
};

const toPlain = (row) => (typeof row.toJSON === 'function' ? row.toJSON() : { ...row });

const toPublic = (row) => {
    const plain = toPlain(row);
    const result = {};
    Object.keys(plain).forEach((name) => {
        if (!hidden.has(name)) result[name] = plain[name];
    });
    // DECIMAL columns arrive as strings ("2990.00"); the website wants a number or null.
    if ('priceAmount' in result) result.priceAmount = result.priceAmount === null ? null : Number(result.priceAmount);
    return result;
};

// GET /api/site-content/public — unauthenticated, read-only, published entries only.
exports.getPublicSiteContent = async (req, res) => {
    try {
        const [promotions, testimonials] = await Promise.all([
            Promotion.findAll({ where: { published: true }, order: ORDER }),
            Testimonial.findAll({ where: { published: true }, order: ORDER })
        ]);
        // Same answer for every visitor; a short cache keeps home-page loads off the database
        // while an edit still reaches the site within a minute.
        res.set('Cache-Control', 'public, max-age=60');
        res.json({
            promotions: promotions.filter((row) => row.published === true).map(toPublic),
            testimonials: testimonials.filter((row) => row.published === true).map(toPublic)
        });
    } catch (error) {
        sendError(res, error, 'Failed to fetch site content');
    }
};

const resourceHandlers = ({ model, entityType, label, plural, fields, required, nameFields }) => {
    const optionalText = Object.keys(fields).filter((name) => /(Th|En)$/.test(name) && !required.includes(name));
    const createSchema = Joi.object({
        ...fields,
        ...Object.fromEntries(required.map((name) => [name, fields[name].required()]))
    });
    const updateSchema = Joi.object(fields).min(1)
        .messages({ 'object.min': 'Provide at least one field to update' });

    // Empty optional text is stored as NULL so the website falls back (English -> Thai) or hides the line.
    const blankToNull = (value) => {
        const copy = { ...value };
        optionalText.forEach((name) => {
            if (copy[name] === '') copy[name] = null;
        });
        return copy;
    };

    const findOrThrow = async (id) => {
        const { error } = idSchema.validate(id);
        const row = error ? null : await model.findByPk(id);
        if (!row) {
            throw notFound(`${label} not found`);
        }
        return row;
    };

    return {
        // GET — managers and admins; unpublished entries included.
        list: async (req, res) => {
            try {
                res.json(await model.findAll({ order: ORDER }));
            } catch (error) {
                sendError(res, error, `Failed to fetch ${plural}`);
            }
        },

        create: async (req, res) => {
            try {
                const value = blankToNull(validateInput(createSchema, req.body));
                if (value.sortOrder === undefined) {
                    // New entries go to the end of the list.
                    value.sortOrder = ((await model.max('sortOrder')) || 0) + 10;
                }
                const row = await model.create(value);

                logger.info(`${label} created`, { id: row.id, published: row.published, userId: req.user.userId });
                recordAudit(req, { action: 'CREATE', entityType, entityId: row.id, after: row });
                res.status(201).json(row);
            } catch (error) {
                sendError(res, error, `Failed to create ${entityType}`);
            }
        },

        update: async (req, res) => {
            try {
                const changes = blankToNull(validateInput(updateSchema, req.body));
                const row = await findOrThrow(req.params.id);

                const before = snapshot(row);
                await row.update(changes);

                logger.info(`${label} updated`, { id: row.id, userId: req.user.userId, fields: Object.keys(changes) });
                recordAudit(req, { action: 'UPDATE', entityType, entityId: row.id, before, after: row });
                res.json(row);
            } catch (error) {
                sendError(res, error, `Failed to update ${entityType}`, { id: req.params.id });
            }
        },

        // PATCH /:id/toggle — publish an unpublished entry, unpublish a published one.
        togglePublished: async (req, res) => {
            try {
                const row = await findOrThrow(req.params.id);
                const wasPublished = row.published;
                await row.update({ published: !wasPublished });

                logger.info(`${label} ${row.published ? 'published' : 'unpublished'}`, { id: row.id, userId: req.user.userId });
                recordAudit(req, {
                    action: 'STATUS_TOGGLE',
                    entityType,
                    entityId: row.id,
                    before: { published: wasPublished },
                    after: { published: row.published }
                });
                res.json(row);
            } catch (error) {
                sendError(res, error, `Failed to update ${entityType}`, { id: req.params.id });
            }
        },

        // PUT /order { ids: [...] } — the listed entries take that order; any not listed follow.
        reorder: async (req, res) => {
            try {
                const { ids } = validateInput(reorderSchema, req.body);

                const result = await sequelize.transaction(async (transaction) => {
                    const all = await model.findAll({ order: ORDER, transaction });
                    const byId = new Map(all.map((row) => [row.id, row]));
                    if (ids.some((id) => !byId.has(id))) {
                        throw notFound(`${label} not found`);
                    }
                    const listed = new Set(ids);
                    const ordered = [...ids, ...all.filter((row) => !listed.has(row.id)).map((row) => row.id)];

                    for (const [index, id] of ordered.entries()) {
                        const position = (index + 1) * 10;
                        if (byId.get(id).sortOrder !== position) {
                            await byId.get(id).update({ sortOrder: position }, { transaction });
                        }
                    }
                    return ordered.map((id) => byId.get(id));
                });

                logger.info(`${label}s reordered`, { count: ids.length, userId: req.user.userId });
                recordAudit(req, { action: 'UPDATE', entityType, entityId: null, fields: ['sortOrder'], metadata: { count: ids.length } });
                res.json(result);
            } catch (error) {
                sendError(res, error, `Failed to update ${entityType} order`);
            }
        },

        // Nothing references these rows, so removing one is a real delete (unlike procedures).
        remove: async (req, res) => {
            try {
                const row = await findOrThrow(req.params.id);
                const before = snapshot(row);
                await row.destroy();

                logger.info(`${label} deleted`, { id: row.id, userId: req.user.userId });
                recordAudit(req, { action: 'DELETE', entityType, entityId: row.id, before, fields: [...nameFields, 'published'] });
                res.json({ success: true, message: `${label} deleted successfully` });
            } catch (error) {
                sendError(res, error, `Failed to delete ${entityType}`, { id: req.params.id });
            }
        }
    };
};

exports.promotions = resourceHandlers(RESOURCES.promotion);
exports.testimonials = resourceHandlers(RESOURCES.testimonial);
