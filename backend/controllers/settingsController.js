const { sequelize } = require('../models');
const logger = require('../utils/logger');
const { recordAudit } = require('../services/auditService');
const { validateInput, sendError } = require('../services/errors');
const { getSettings, visibleSettings, updateSettings, updateSchema } = require('../services/clinicSettingsService');

// GET /api/settings  (any signed-in user; patients receive the non-sensitive settings only)
exports.getSettings = async (req, res) => {
    try {
        res.json(visibleSettings(await getSettings(), req.user.role));
    } catch (error) {
        sendError(res, error, 'Failed to fetch settings');
    }
};

// PUT /api/settings  { toothNumbering: 'universal' | 'fdi' }  (manager, admin)
// Unknown keys and values are rejected. Responds with the complete settings after the change.
exports.updateSettings = async (req, res) => {
    try {
        const changes = validateInput(updateSchema, req.body);
        const { before, after, changed } = await sequelize.transaction(
            (transaction) => updateSettings(changes, { userId: req.user.userId, transaction })
        );

        if (changed.length > 0) {
            const only = (settings) => Object.fromEntries(changed.map((key) => [key, settings[key]]));
            logger.info('Clinic settings changed', { keys: changed, userId: req.user.userId });
            recordAudit(req, {
                action: 'UPDATE',
                entityType: 'clinic_setting',
                entityId: changed.join(','),
                before: only(before),
                after: only(after)
            });
        }
        res.json(visibleSettings(after, req.user.role));
    } catch (error) {
        sendError(res, error, 'Failed to update settings');
    }
};
