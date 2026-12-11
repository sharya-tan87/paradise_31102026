import React from 'react';
import { Activity, CheckCircle, Loader2, LogIn } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BUTTON_PRIMARY } from './ui/styles';
import { personName } from './clinical/format';
import { nextVisitStep } from '../utils/visitFlow';

const STEP_ICON = { checkIn: LogIn, start: Activity, complete: CheckCircle };

/**
 * The button for an appointment's next visit step (Check in / Start treatment / Complete visit);
 * renders nothing for finished visits. `onAdvance(appointment, nextStatus)` performs the change.
 */
const VisitStepButton = ({ appointment, onAdvance, pending = false, disabled = false, className = BUTTON_PRIMARY }) => {
    const { t } = useTranslation();
    const step = nextVisitStep(appointment.status);
    if (!step) return null;
    const Icon = STEP_ICON[step.key];
    const name = personName(appointment.patient) || appointment.patientHN || '';
    return (
        <button
            type="button"
            onClick={() => onAdvance(appointment, step.status)}
            disabled={pending || disabled}
            aria-label={t(`clinicalFlow.visit.${step.key}Label`, { name })}
            className={className}
        >
            {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Icon className="h-4 w-4" aria-hidden="true" />}
            {pending ? t('clinicalFlow.visit.updating') : t(`clinicalFlow.visit.${step.key}`)}
        </button>
    );
};

export default VisitStepButton;
