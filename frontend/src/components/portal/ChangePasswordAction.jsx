import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BUTTON_SECONDARY } from '../ui/styles';
import ChangePasswordDialog from './ChangePasswordDialog';

const TEXT_LINK =
    'inline-flex min-h-[44px] items-center gap-2 rounded-lg font-medium text-brand transition-colors ' +
    'hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

/**
 * "Change password" control for the patient portal; opens ChangePasswordDialog.
 *   variant    'button' (full-width secondary button, profile card) or 'link' (compact text link)
 *   className  extra classes for the trigger
 */
const ChangePasswordAction = ({ userId, variant = 'button', className = '' }) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);

    if (!userId) return null;

    const triggerClass = variant === 'link' ? TEXT_LINK : `${BUTTON_SECONDARY} mt-4 w-full`;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                className={`${triggerClass} ${className}`.trim()}
            >
                <KeyRound className="h-5 w-5 text-brand" aria-hidden="true" />
                {t('changePassword.open')}
            </button>
            <ChangePasswordDialog open={open} onClose={() => setOpen(false)} userId={userId} />
        </>
    );
};

export default ChangePasswordAction;
