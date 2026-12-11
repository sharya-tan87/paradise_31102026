import React from 'react';
import { useTranslation } from 'react-i18next';

/** Visual marker for a required field; the input itself carries aria-required="true". */
export const RequiredMark = () => <span aria-hidden="true"> *</span>;

/** One "* required" explanation per form. */
export const RequiredNote = ({ className = '' }) => {
    const { t } = useTranslation();
    return <p className={`text-sm text-body ${className}`}>{t('clinicalFlow.requiredNote')}</p>;
};
