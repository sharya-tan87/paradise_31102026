/**
 * Pure helpers for the clinic's procedure list. The list itself (codes, names, prices) is NOT
 * kept in code: the clinic maintains it on Service Management > Procedures and the app reads it
 * from GET /api/procedures (see utils/useProcedures.js). Every helper takes the list as its
 * first argument.
 *
 * A procedure has:
 *   label           English clinical (CDT-style) name, shown to staff
 *   labelTh         Thai clinical name, shown to staff using the Thai interface
 *   patientLabel    plain-language English name, shown to patients (portal)
 *   patientLabelTh  plain-language Thai name, shown to patients (portal)
 * getProcedureLabel / getPatientProcedureLabel fall back to the English `label`, then to the
 * code itself, so an unknown (or since-removed) code is still shown as something.
 */

const isThai = (language) => String(language || '').toLowerCase().startsWith('th');

const normalise = (code) => String(code ?? '').trim().toUpperCase();

/** The entry for `code` (case and surrounding spaces ignored) in `procedures`, or undefined. */
export const findProcedure = (procedures, code) => {
  const wanted = normalise(code);
  return wanted ? (procedures || []).find((procedure) => normalise(procedure.code) === wanted) : undefined;
};

const unknownLabel = (code) => (code === null || code === undefined ? '' : String(code));

/**
 * Clinical name of a procedure for staff screens: Thai when `language` is Thai and a Thai name
 * exists, otherwise the English `label`; an unknown code is returned as-is.
 */
export const getProcedureLabel = (procedures, code, language = 'en') => {
  const procedure = findProcedure(procedures, code);
  if (!procedure) return unknownLabel(code);
  return (isThai(language) && procedure.labelTh) || procedure.label;
};

/**
 * Plain-language name of a procedure for patients: patientLabelTh / patientLabel, then the
 * clinical name in the same language, then the English `label`; an unknown code is returned as-is.
 */
export const getPatientProcedureLabel = (procedures, code, language = 'en') => {
  const procedure = findProcedure(procedures, code);
  if (!procedure) return unknownLabel(code);
  if (isThai(language)) return procedure.patientLabelTh || procedure.labelTh || procedure.label;
  return procedure.patientLabel || procedure.label;
};

/** Standard price of a procedure as a number (0 when unknown). */
export const getProcedurePrice = (procedures, code) => Number(findProcedure(procedures, code)?.price) || 0;
