/**
 * Audit trail writer. Controllers call `recordAudit(req, {...})` after a change
 * has been committed (or after a login attempt) and do NOT await it:
 *
 *   recordAudit(req, { action: 'UPDATE', entityType: 'expense', entityId: expense.id, before, after: expense });
 *
 * Guarantees:
 *   - it never throws or rejects into the request path (failures are logged);
 *   - it never stores secrets or sensitive data. Values are kept only for the
 *     fields listed in VALUE_FIELDS for the entity type, and never for a field
 *     whose name looks sensitive (passwords, tokens, hashes, phone, ID numbers,
 *     notes, medical text, contact details ...). Every other changed field is
 *     recorded by name only. Metadata keys that look sensitive are dropped.
 *
 * Writes are skipped under Jest (NODE_ENV=test) unless AUDIT_LOG=on, so tests
 * that stub models never write to a real database; AUDIT_LOG=off disables
 * auditing anywhere.
 */
const { AuditLog } = require('../models');
const logger = require('../utils/logger');

/** Fields whose before/after VALUES may be stored, per entity type. Anything else: name only. */
const VALUE_FIELDS = Object.freeze({
    user: ['username', 'role', 'active'],
    dentist_profile: ['specializations', 'availableDays', 'consultationFee', 'experience'],
    service: ['name', 'nameTh', 'category', 'basePrice', 'duration', 'active', 'sortOrder'],
    procedure: ['code', 'label', 'labelTh', 'patientLabel', 'patientLabelTh', 'price', 'active', 'sortOrder'],
    clinic_setting: ['toothNumbering'],
    // Public marketing claims: keep what was promised and when it was shown.
    promotion: [
        'titleTh', 'titleEn', 'badgeTh', 'badgeEn', 'priceLabelTh', 'priceLabelEn', 'priceAmount',
        'highlightTh', 'highlightEn', 'finePrintTh', 'finePrintEn', 'featured', 'published', 'sortOrder'
    ],
    // The reviewer's name and words are recorded by field name only.
    testimonial: ['serviceTh', 'serviceEn', 'rating', 'published', 'sortOrder'],
    expense: ['expenseDate', 'category', 'amount', 'vendor'],
    inventory_item: ['itemName', 'category', 'quantity', 'unit', 'reorderLevel', 'unitCost', 'supplier'],
    patient: ['active'],
    invoice: [
        'invoiceNumber', 'invoiceDate', 'dueDate', 'subtotal', 'discount', 'vatIncluded',
        'taxAmount', 'totalAmount', 'amountPaid', 'paymentStatus', 'paymentMethod', 'paymentDate'
    ],
    report: [],
    treatment: ['treatmentDate', 'status', 'estimatedCost', 'performedBy', 'appointmentId'],
    appointment: ['appointmentDate', 'startTime', 'endTime', 'status', 'dentistId', 'serviceType', 'active'],
    appointment_request: ['status', 'appointmentId']
});

// Never stored as a value (and dropped from metadata), whatever the entity.
const SENSITIVE_NAME = /pass|token|secret|hash|salt|otp|phone|mobile|national|citizen|id_?card|passport|tax_?id|note|diagnos|medical|allerg|clinical|complaint|symptom|address|email|birth|dob|license|bio/i;

// Bookkeeping columns that are not worth recording as "changed".
const IGNORED_FIELDS = new Set(['id', 'created_at', 'updated_at', 'createdAt', 'updatedAt', 'deletedAt', 'deleted_at']);

const MAX_FIELDS = 50;
const MAX_STRING = 200;
const MAX_CHANGES_BYTES = 8 * 1024;

const isEnabled = () => {
    const setting = String(process.env.AUDIT_LOG || '').toLowerCase();
    if (setting === 'off') return false;
    return process.env.NODE_ENV !== 'test' || setting === 'on';
};

/**
 * A copy of a record's current values. Sequelize's get({ plain: true }) can return the
 * instance's live dataValues object, so take a copy before calling update().
 */
const snapshot = (value) => {
    if (!value || typeof value !== 'object') return null;
    if (typeof value.get === 'function') return { ...value.get({ plain: true }) };
    return { ...value };
};
const toPlain = snapshot;

const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** A storable form of a value: primitives (strings truncated), dates as ISO, short primitive arrays. */
const normalise = (value) => {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
    if (typeof value === 'string') return truncate(value, MAX_STRING);
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (Array.isArray(value) && value.length <= 20 && value.every((item) => ['string', 'number', 'boolean'].includes(typeof item))) {
        return value.map((item) => (typeof item === 'string' ? truncate(item, 50) : item));
    }
    return undefined; // objects and long arrays: name only
};

const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const canStoreValue = (entityType, field) =>
    (VALUE_FIELDS[entityType] || []).includes(field) && !SENSITIVE_NAME.test(field);

/**
 * Builds the `changes` column: changed field names, plus before/after values
 * for the allow-listed, non-sensitive fields only.
 */
const buildChanges = (entityType, { before, after, fields, metadata }) => {
    const previous = toPlain(before);
    const next = toPlain(after);

    let names;
    if (Array.isArray(fields)) {
        names = fields.filter((name) => typeof name === 'string');
    } else if (previous && next) {
        names = Object.keys(next).filter((name) => Object.prototype.hasOwnProperty.call(previous, name)
            && !sameValue(previous[name], next[name]));
    } else {
        const source = next || previous || {};
        names = Object.keys(source).filter((name) => source[name] !== null && source[name] !== undefined);
    }
    names = [...new Set(names)].filter((name) => !IGNORED_FIELDS.has(name)).slice(0, MAX_FIELDS);

    const changes = {};
    if (names.length > 0) changes.fields = names;

    const pick = (source) => {
        if (!source) return null;
        const values = {};
        names.forEach((name) => {
            if (!canStoreValue(entityType, name) || !Object.prototype.hasOwnProperty.call(source, name)) return;
            const value = normalise(source[name]);
            if (value !== undefined) values[name] = value;
        });
        return Object.keys(values).length > 0 ? values : null;
    };
    const beforeValues = pick(previous);
    const afterValues = pick(next);
    if (beforeValues) changes.before = beforeValues;
    if (afterValues) changes.after = afterValues;

    const safeMetadata = sanitiseMetadata(metadata);
    if (safeMetadata) changes.metadata = safeMetadata;

    if (Object.keys(changes).length === 0) return null;
    if (Buffer.byteLength(JSON.stringify(changes), 'utf8') > MAX_CHANGES_BYTES) {
        // Too large to keep values: fall back to the field names (and metadata) only.
        delete changes.before;
        delete changes.after;
    }
    return changes;
};

/** Flat metadata with primitive values; sensitive-looking keys are dropped. */
function sanitiseMetadata(metadata) {
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
    const safe = {};
    Object.entries(metadata).slice(0, 20).forEach(([key, value]) => {
        if (SENSITIVE_NAME.test(key)) return;
        const normalised = normalise(value);
        if (normalised !== undefined) safe[truncate(key, 50)] = normalised;
    });
    return Object.keys(safe).length > 0 ? safe : null;
}

const actorFrom = (req, actor) => {
    const source = actor !== undefined ? actor : req && req.user ? {
        id: req.user.userId,
        username: req.user.username,
        role: req.user.role
    } : null;
    if (!source) return { actorId: null, actorUsername: null, actorRole: null };
    return {
        actorId: typeof source.id === 'string' ? source.id : null,
        actorUsername: typeof source.username === 'string' ? truncate(source.username, 50) : null,
        actorRole: typeof source.role === 'string' ? truncate(source.role, 20) : null
    };
};

const requestOrigin = (req) => {
    const userAgent = req && typeof req.get === 'function' ? req.get('user-agent') : undefined;
    return {
        ipAddress: req && typeof req.ip === 'string' ? truncate(req.ip, 45) : null,
        userAgent: typeof userAgent === 'string' && userAgent ? truncate(userAgent, 255) : null
    };
};

/**
 * Builds the row recordAudit would write (exported for tests).
 * @param {import('express').Request|null} req
 * @param {object} event
 * @param {string} event.action      one of AuditLog.ACTIONS
 * @param {string} event.entityType  one of AuditLog.ENTITY_TYPES
 * @param {string|number} [event.entityId]
 * @param {object} [event.before]    record (or Sequelize instance) before the change
 * @param {object} [event.after]     record (or Sequelize instance) after the change
 * @param {string[]} [event.fields]  changed field names, when before/after cannot tell
 * @param {object} [event.metadata]  small flat context (no secrets: sensitive keys are dropped)
 * @param {{id, username, role}|null} [event.actor] overrides req.user (e.g. at login)
 */
const buildAuditEntry = (req, event) => {
    if (!event || !AuditLog.ACTIONS.includes(event.action)) {
        throw new TypeError(`Unknown audit action: ${event && event.action}`);
    }
    if (!AuditLog.ENTITY_TYPES.includes(event.entityType)) {
        throw new TypeError(`Unknown audit entity type: ${event.entityType}`);
    }
    return {
        ...actorFrom(req, event.actor),
        action: event.action,
        entityType: event.entityType,
        entityId: event.entityId === undefined || event.entityId === null ? null : truncate(String(event.entityId), 64),
        changes: buildChanges(event.entityType, event),
        ...requestOrigin(req)
    };
};

/**
 * Records an audit event. Never throws and never rejects; resolves to the
 * created row, or null when auditing is disabled or the write failed.
 */
const recordAudit = async (req, event) => {
    try {
        if (!isEnabled()) return null;
        return await AuditLog.create(buildAuditEntry(req, event));
    } catch (error) {
        logger.error('Failed to write audit log entry', {
            action: event && event.action,
            entityType: event && event.entityType,
            error: error.message
        });
        return null;
    }
};

/**
 * Records an admin edit of a user account as separate, filterable events:
 * ROLE_CHANGE, SUSPEND / ACTIVATE, PASSWORD_RESET, and UPDATE for any other fields.
 * @param {object} before  the account's values before the edit (role, active, email, names)
 * @param {object} after   the account after the edit
 * @param {string[]} fields  the fields the request changed (password included)
 */
const recordUserUpdate = async (req, { userId, before, after, fields = [] }) => {
    const previous = toPlain(before) || {};
    const next = toPlain(after) || {};
    const changed = (field) => fields.includes(field) && !sameValue(previous[field], next[field]);
    const base = { entityType: 'user', entityId: userId };
    const events = [];
    if (changed('role')) {
        events.push({ ...base, action: 'ROLE_CHANGE', before: previous, after: next, fields: ['role'] });
    }
    if (changed('active')) {
        events.push({ ...base, action: next.active ? 'ACTIVATE' : 'SUSPEND', before: previous, after: next, fields: ['active'] });
    }
    if (fields.includes('password')) {
        events.push({ ...base, action: 'PASSWORD_RESET', metadata: { generated: false } });
    }
    const other = fields.filter((field) => !['role', 'active', 'password'].includes(field) && changed(field));
    if (other.length > 0) {
        events.push({ ...base, action: 'UPDATE', before: previous, after: next, fields: other });
    }
    return Promise.all(events.map((event) => recordAudit(req, event)));
};

module.exports = {
    recordAudit,
    recordUserUpdate,
    snapshot,
    buildAuditEntry,
    VALUE_FIELDS,
    SENSITIVE_NAME
};
