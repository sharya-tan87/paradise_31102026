import React from 'react';
import { useTranslation } from 'react-i18next';
import { getStatusDefinition, statusBadgeClasses } from './clinical/status';

/** Status pill. `type` is one of request (default), appointment, treatment, invoice. */
const StatusBadge = ({ status, type = 'request' }) => {
    const { t } = useTranslation();
    const { labelKey } = getStatusDefinition(type, status);

    return (
        <span
            className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadgeClasses(type, status)}`}
        >
            {labelKey ? t(labelKey) : status}
        </span>
    );
};

export default StatusBadge;
