import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BUTTON_SECONDARY } from '../ui/styles';
import ChangePasswordDialog from './ChangePasswordDialog';

/** "Change password" button for the patient portal profile card; opens ChangePasswordDialog. */
const ChangePasswordAction = ({ userId }) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);

    if (!userId) return null;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                className={`${BUTTON_SECONDARY} mt-4 w-full`}
            >
                <KeyRound className="h-5 w-5 text-brand" aria-hidden="true" />
                {t('changePassword.open')}
            </button>
            <ChangePasswordDialog open={open} onClose={() => setOpen(false)} userId={userId} />
        </>
    );
};

export default ChangePasswordAction;
