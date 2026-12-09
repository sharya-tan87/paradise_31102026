/**
 * Linking a Patient record to the `patient`-role login that may see it in the patient portal.
 * Used by PATCH /api/patients/:hn (staff side); the portal itself resolves the link from the
 * authenticated user only (see controllers/portalController.js).
 */
const Joi = require('joi');
const { Patient, User, Sequelize } = require('../models');
const { badRequest, conflict, validateInput } = require('./errors');

const { Op } = Sequelize;

const portalUserIdSchema = Joi.string().guid().allow(null).label('userId');

/**
 * Splits the optional `userId` out of an update body. `userId` is `undefined` when the body does
 * not mention it, `null` to unlink, or a validated UUID.
 * @param {object} body
 * @returns {{ userId: string|null|undefined, rest: object }}
 */
const extractPortalUserId = (body) => {
    if (!body || typeof body !== 'object' || Array.isArray(body) || !('userId' in body)) {
        return { userId: undefined, rest: body };
    }
    const { userId, ...rest } = body;
    return { userId: validateInput(portalUserIdSchema, userId), rest };
};

const invalidUser = (message) => badRequest('Validation failed', [{ field: 'userId', message }]);

/**
 * Checks that `userId` may be linked to the patient `hn`: the user exists, is active, has the
 * `patient` role and is not already linked to another patient record (409). Unlinking (null)
 * always passes.
 * @param {string} hn
 * @param {string|null} userId
 * @param {{ transaction?: object }} [options]
 */
const assertLinkable = async (hn, userId, { transaction } = {}) => {
    if (userId === null) return;

    const user = await User.findByPk(userId, { attributes: ['id', 'role', 'active'], transaction });
    if (!user) {
        throw invalidUser('User not found');
    }
    if (!user.active) {
        throw invalidUser('User account is deactivated');
    }
    if (user.role !== 'patient') {
        throw invalidUser('Only an account with the patient role can be linked to a patient record');
    }

    const linkedElsewhere = await Patient.findOne({
        where: { userId, hn: { [Op.ne]: hn } },
        attributes: ['hn'],
        transaction
    });
    if (linkedElsewhere) {
        throw conflict(
            `This account is already linked to patient ${linkedElsewhere.hn}. Unlink it there first.`,
            'PORTAL_USER_ALREADY_LINKED'
        );
    }
};

/** Maps a unique-index violation on patients.userId (concurrent link) to the same 409. */
const asLinkConflict = (error) => {
    const isUserIdUnique = error instanceof Sequelize.UniqueConstraintError
        && (error.fields && Object.keys(error.fields).some((field) => /user_?id/i.test(field)));
    return isUserIdUnique
        ? conflict('This account is already linked to another patient record.', 'PORTAL_USER_ALREADY_LINKED')
        : error;
};

module.exports = {
    extractPortalUserId,
    assertLinkable,
    asLinkConflict
};
