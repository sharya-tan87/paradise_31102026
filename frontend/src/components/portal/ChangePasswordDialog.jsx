import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle, KeyRound, Loader2 } from 'lucide-react';
import Modal from '../ui/Modal';
import { PasswordField } from '../auth/FormField';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../ui/styles';
import { clearSession, updateUserProfile } from '../../services/api';
import { fitsPasswordMaxBytes, meetsPasswordPolicy } from '../../utils/password';
import { applyServerFieldErrors } from '../../utils/serverFieldErrors';

const FORM_ID = 'portal-change-password-form';
const FIELDS = ['currentPassword', 'newPassword', 'confirmPassword'];
const CODE_FIELDS = { CURRENT_PASSWORD_INCORRECT: 'currentPassword', PASSWORD_POLICY: 'newPassword' };

const buildSchema = (t) => yup.object({
    currentPassword: yup.string().required(t('changePassword.errors.currentRequired')),
    newPassword: yup.string()
        .required(t('changePassword.errors.newRequired'))
        .test('policy', t('register.errors.passwordPolicy'), (value) => !value || meetsPasswordPolicy(value))
        .test('max-bytes', t('register.errors.passwordTooLong'), fitsPasswordMaxBytes),
    confirmPassword: yup.string()
        .required(t('register.errors.confirmRequired'))
        .oneOf([yup.ref('newPassword')], t('register.errors.passwordMismatch')),
});

// Mounted only while open, so every open starts with empty fields
const ChangePasswordForm = ({ userId, onClose }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const schema = useMemo(() => buildSchema(t), [t]);
    const [error, setError] = useState(null);
    const [changed, setChanged] = useState(false);

    const { register, handleSubmit, setError: setFieldError, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    });

    const onSubmit = async ({ currentPassword, newPassword }) => {
        setError(null);
        try {
            // The same profile endpoint staff use (StaffProfileModal); JSON is accepted
            await updateUserProfile(userId, { currentPassword, newPassword });
            setChanged(true);
        } catch (saveError) {
            const { matched, unmatched } = applyServerFieldErrors(saveError, FIELDS, setFieldError, CODE_FIELDS);
            if (!matched || unmatched.length > 0) setError({ message: saveError.message, details: unmatched });
        }
    };

    // The server ends every session when the password changes
    const signInAgain = () => {
        clearSession();
        navigate('/login', { replace: true });
    };

    if (changed) {
        return (
            <Modal
                open
                onClose={signInAgain}
                title={t('changePassword.title')}
                size="sm"
                footer={<button type="button" onClick={signInAgain} className={BUTTON_PRIMARY}>{t('staffProfile.signInAgain')}</button>}
            >
                <p role="status" className="flex items-start gap-3 text-body">
                    <CheckCircle className="mt-0.5 shrink-0 text-status-success" size={22} aria-hidden="true" />
                    {t('changePassword.done')}
                </p>
            </Modal>
        );
    }

    // While the change is in flight the dialog cannot be dismissed (X, Escape, backdrop): closing it
    // would hide the "signed out on all devices" outcome and the patient would be logged out unexplained.
    const closeUnlessSubmitting = () => {
        if (!isSubmitting) onClose();
    };

    const footer = (
        <>
            <button type="button" onClick={closeUnlessSubmitting} disabled={isSubmitting} className={BUTTON_SECONDARY}>
                {t('common.cancel')}
            </button>
            <button type="submit" form={FORM_ID} disabled={isSubmitting} className={BUTTON_PRIMARY}>
                {isSubmitting
                    ? <Loader2 className="animate-spin motion-reduce:animate-none" size={18} aria-hidden="true" />
                    : <KeyRound size={18} aria-hidden="true" />}
                {t('changePassword.submit')}
            </button>
        </>
    );

    return (
        <Modal open onClose={closeUnlessSubmitting} title={t('changePassword.title')} size="sm" error={error} footer={footer}>
            <p className="mb-5 text-sm text-body">{t('changePassword.intro')}</p>
            <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                <PasswordField
                    id="portal-currentPassword"
                    label={t('changePassword.current')}
                    autoComplete="current-password"
                    registration={register('currentPassword')}
                    error={errors.currentPassword}
                />
                <PasswordField
                    id="portal-newPassword"
                    label={t('changePassword.new')}
                    hint={t('register.passwordHint')}
                    registration={register('newPassword')}
                    error={errors.newPassword}
                />
                <PasswordField
                    id="portal-confirmPassword"
                    label={t('changePassword.confirm')}
                    registration={register('confirmPassword')}
                    error={errors.confirmPassword}
                />
            </form>
        </Modal>
    );
};

/**
 * Lets a signed-in patient change their own password.
 *   open     whether the dialog is shown
 *   onClose  () => void
 *   userId   the signed-in account's id
 */
const ChangePasswordDialog = ({ open, onClose, userId }) => (
    open && userId ? <ChangePasswordForm userId={userId} onClose={onClose} /> : null
);

export default ChangePasswordDialog;
