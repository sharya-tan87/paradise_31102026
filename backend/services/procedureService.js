/**
 * Lookups of the clinic-maintained procedure list (the `procedures` table) for the code that
 * records or reports treatments. Treatments store only procedure codes; names and prices are read
 * from here, so a correction made on the Procedures screen applies everywhere.
 */
const { Op } = require('sequelize');
const { Procedure } = require('../models');
const { badRequest } = require('./errors');

const LABEL_ATTRIBUTES = ['code', 'label', 'labelTh', 'patientLabel', 'patientLabelTh'];

const normalizeCode = (code) => String(code ?? '').trim().toUpperCase();

/** Procedures (any status) for the given codes, keyed by code. Inactive ones stay resolvable. */
const findProceduresByCodes = async (codes, { attributes, transaction } = {}) => {
    const unique = [...new Set((codes || []).map(normalizeCode).filter(Boolean))];
    if (unique.length === 0) return new Map();
    const rows = await Procedure.findAll({ where: { code: { [Op.in]: unique } }, attributes, transaction });
    return new Map(rows.map((row) => [row.code, row]));
};

/**
 * Checks that every code is an ACTIVE procedure and returns them in the order given.
 * Codes in `allowedInactive` (those a treatment already carries) are accepted even if the clinic
 * has since deactivated them, so an old record can still be edited.
 */
const resolveOfferedProcedures = async (codes, { allowedInactive = [], transaction } = {}) => {
    const byCode = await findProceduresByCodes(codes, { transaction });
    const keep = new Set(allowedInactive.map(normalizeCode));
    const invalid = codes.filter((code) => {
        const procedure = byCode.get(normalizeCode(code));
        return !procedure || (!procedure.active && !keep.has(procedure.code));
    });
    if (invalid.length > 0) {
        throw badRequest('Validation failed', [{
            field: 'procedureCodes',
            message: `procedureCodes contains an unknown or inactive procedure code: ${invalid.join(', ')}`
        }]);
    }
    return codes.map((code) => byCode.get(normalizeCode(code)));
};

/** English clinical names for invoice line items; a code with no procedure row stays as the code. */
const labelsForCodes = async (codes, { transaction } = {}) => {
    const byCode = await findProceduresByCodes(codes, { attributes: LABEL_ATTRIBUTES, transaction });
    return (list) => (list || []).map((code) => byCode.get(normalizeCode(code))?.label || String(code));
};

module.exports = {
    LABEL_ATTRIBUTES,
    normalizeCode,
    findProceduresByCodes,
    resolveOfferedProcedures,
    labelsForCodes
};
