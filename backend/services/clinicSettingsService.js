/**
 * Clinic-wide settings the managers change in the app (the `clinic_settings` key/value table).
 *
 * DEFINITIONS is the whitelist: a key that is not listed here cannot be read or written through
 * the API, whatever the table contains. Each entry has
 *   schema   Joi schema of an acceptable value
 *   default  value used until the clinic changes it (so a deploy changes nothing by itself)
 *   public   true when every signed-in user, patients included, may read it. Keep anything
 *            sensitive `public: false`; it is then returned to managers and admins only.
 */
const Joi = require('joi');
const { ClinicSetting } = require('../models');
const { TOOTH_NUMBERING_SYSTEMS } = require('../utils/toothNumbering');
const logger = require('../utils/logger');

const MANAGING_ROLES = ['manager', 'admin'];

const DEFINITIONS = Object.freeze({
    // How tooth numbers are shown and entered. Stored tooth numbers are always Universal 1-32.
    toothNumbering: {
        schema: Joi.string().valid(...TOOTH_NUMBERING_SYSTEMS),
        default: 'universal',
        public: true
    }
});

const SETTING_KEYS = Object.freeze(Object.keys(DEFINITIONS));

/** Joi schema of a PUT /api/settings body: known keys only, at least one. */
const updateSchema = Joi.object(
    Object.fromEntries(SETTING_KEYS.map((key) => [key, DEFINITIONS[key].schema]))
).min(1).messages({ 'object.min': 'Provide at least one setting to change' });

const defaults = () => Object.fromEntries(SETTING_KEYS.map((key) => [key, DEFINITIONS[key].default]));

/** A stored value, or the default when it is missing, unreadable or no longer acceptable. */
const decode = (key, raw) => {
    try {
        const { error, value } = DEFINITIONS[key].schema.validate(JSON.parse(raw));
        if (!error) return value;
    } catch {
        // fall through to the default
    }
    logger.warn('Clinic setting has an invalid stored value; using the default', { key });
    return DEFINITIONS[key].default;
};

/** Every setting with its current value (defaults filled in). */
const getSettings = async ({ transaction } = {}) => {
    const rows = await ClinicSetting.findAll({ where: { key: SETTING_KEYS }, transaction });
    const settings = defaults();
    rows.forEach((row) => {
        settings[row.key] = decode(row.key, row.value);
    });
    return settings;
};

/** The settings a user of this role may see. */
const visibleSettings = (settings, role, definitions = DEFINITIONS) => Object.fromEntries(
    Object.entries(settings).filter(([key]) => definitions[key]?.public === true || MANAGING_ROLES.includes(role))
);

/**
 * Stores already-validated changes. Returns { before, after, changed } where before/after are the
 * complete settings and `changed` lists the keys whose value really changed.
 */
const updateSettings = async (changes, { userId = null, transaction } = {}) => {
    const before = await getSettings({ transaction });
    const changed = Object.keys(changes).filter((key) => SETTING_KEYS.includes(key) && changes[key] !== before[key]);
    for (const key of changed) {
        await ClinicSetting.upsert({ key, value: JSON.stringify(changes[key]), updatedBy: userId }, { transaction });
    }
    const after = { ...before, ...Object.fromEntries(changed.map((key) => [key, changes[key]])) };
    return { before, after, changed };
};

module.exports = {
    DEFINITIONS,
    SETTING_KEYS,
    MANAGING_ROLES,
    updateSchema,
    getSettings,
    visibleSettings,
    updateSettings
};
