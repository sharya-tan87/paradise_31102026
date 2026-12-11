import React from 'react';
import { useTranslation } from 'react-i18next';
import { getPatientStatusLabelKey, getStatusDefinition, statusBadgeClasses } from './clinical/status';

const PILL_BASE = 'inline-flex items-center whitespace-nowrap rounded-full border font-medium';

const SIZE_CLASSES = {
    sm: 'px-2.5 py-0.5 text-xs', // dense staff tables
    md: 'px-3 py-1 text-sm', // patient-facing screens
};

/**
 * Status pill.
 *   status    raw status value, e.g. "pending", "partially-paid"
 *   type      'request' (default) | 'appointment' | 'treatment' | 'invoice'
 *   size      'sm' (default, text-xs) | 'md' (text-sm)
 *   audience  'staff' (default) | 'patient': patient screens get patient wording where it exists
 *             (e.g. a pending request reads "Awaiting confirmation")
 */
const StatusBadge = ({ status, type = 'request', size = 'sm', audience = 'staff' }) => {
    const { t } = useTranslation();
    const labelKey = audience === 'patient' ? getPatientStatusLabelKey(type, status) : getStatusDefinition(type, status).labelKey;

    return (
        <span className={`${PILL_BASE} ${SIZE_CLASSES[size] || SIZE_CLASSES.sm} ${statusBadgeClasses(type, status)}`}>
            {labelKey ? t(labelKey) : status}
        </span>
    );
};

const ROLE_BADGE_CLASSES = {
    admin: 'bg-brand-dark text-white border-brand-dark',
    manager: 'bg-brand text-white border-brand',
    dentist: 'bg-white text-brand border-brand',
    staff: 'bg-brand-light text-brand-dark border-brand-light',
    patient: 'bg-white text-body border-brand-light',
};

/**
 * User role pill (admin, manager, dentist, staff, patient), brand colours only.
 *   role  role id; unknown roles show the raw value in the patient style
 *   size  'sm' (default) | 'md'
 */
export const RoleBadge = ({ role, size = 'sm' }) => {
    const { t } = useTranslation();

    return (
        <span className={`${PILL_BASE} ${SIZE_CLASSES[size] || SIZE_CLASSES.sm} ${ROLE_BADGE_CLASSES[role] || ROLE_BADGE_CLASSES.patient}`}>
            {t(`staffDashboard.role.${role}`, { defaultValue: role })}
        </span>
    );
};

export default StatusBadge;
