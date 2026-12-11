import React, { useEffect, useId, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { useNavigate } from 'react-router-dom';
import { Save, Loader2, User, Mail, Lock, Eye, EyeOff, Camera, CheckCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { RequiredMark, RequiredNote } from './forms/RequiredMark';
import { clearSession, updateStoredUser, updateUserProfile } from '../services/api';
import { IMAGE_ACCEPT, assetUrl, imageFileError } from './clinical/format';

const FORM_ID = 'staff-profile-form';

// Mirrors the backend password policy (utils/passwordGenerator.js)
const PASSWORD_MIN_LENGTH = 8;
const meetsPasswordPolicy = (value) =>
    value.length >= PASSWORD_MIN_LENGTH && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);

const buildSchema = (t) => yup.object({
    username: yup.string().trim()
        .required(t('staffProfile.error.usernameRequired'))
        .matches(/^[A-Za-z0-9._-]{3,50}$/, t('staffProfile.error.usernameInvalid')),
    // Every account must keep an email (the server column is NOT NULL); an empty field used to be dropped silently
    email: yup.string().trim()
        .required(t('staffProfile.error.emailRequired'))
        .email(t('staffProfile.error.invalidEmail'))
        .max(100, t('staffProfile.error.invalidEmail')),
    currentPassword: yup.string().when('newPassword', {
        is: (value) => Boolean(value),
        then: (schema) => schema.required(t('staffProfile.error.currentPasswordRequired')),
    }),
    newPassword: yup.string().test('policy', t('staffProfile.error.passwordPolicy'), (value) => !value || meetsPasswordPolicy(value)),
    confirmPassword: yup.string().when('newPassword', {
        is: (value) => Boolean(value),
        then: (schema) => schema.oneOf([yup.ref('newPassword')], t('staffProfile.error.passwordMismatch')),
    }),
});

const PasswordField = ({ id, label, registration, error, errorId, hintId, visible, onToggle, toggleLabel, autoComplete }) => (
    <div>
        <label htmlFor={id} className={LABEL}>{label}</label>
        <div className="relative">
            <input
                id={id}
                type={visible ? 'text' : 'password'}
                autoComplete={autoComplete}
                {...registration}
                className={`${INPUT} pr-12 ${error ? INPUT_INVALID : ''}`}
                aria-invalid={error ? 'true' : 'false'}
                aria-describedby={[error ? errorId : null, hintId].filter(Boolean).join(' ') || undefined}
            />
            <button
                type="button"
                onClick={onToggle}
                className="absolute right-0 top-0 flex h-full min-w-[44px] items-center justify-center text-brand hover:text-brand-dark"
                aria-label={toggleLabel}
                aria-pressed={visible}
            >
                {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
        </div>
        {error && <p id={errorId} className={FIELD_ERROR}>{error.message}</p>}
    </div>
);

// Mounted only while open, so each open starts from the stored user
const StaffProfileDialog = ({ onClose, onSaved, user }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;
    const schema = useMemo(() => buildSchema(t), [t]);

    const [error, setError] = useState(null);
    const [visible, setVisible] = useState({ currentPassword: false, newPassword: false, confirmPassword: false });
    const [imageFile, setImageFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [imageError, setImageError] = useState(null);
    const [passwordChanged, setPasswordChanged] = useState(false);

    const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: {
            username: user.username || '',
            email: user.email || '',
            currentPassword: '',
            newPassword: '',
            confirmPassword: '',
        },
    });

    useEffect(() => () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
    }, [previewUrl]);

    const toggle = (name) => setVisible((current) => ({ ...current, [name]: !current[name] }));

    const handleImageChange = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        const rejection = imageFileError(file);
        setImageError(rejection ? t(rejection) : null);
        if (rejection) return;
        setImageFile(file);
        setPreviewUrl(URL.createObjectURL(file));
    };

    const onSubmit = async (data) => {
        setError(null);
        const formData = new FormData();
        formData.append('username', data.username);
        formData.append('email', data.email);
        if (data.newPassword) {
            formData.append('currentPassword', data.currentPassword);
            formData.append('newPassword', data.newPassword);
        }
        if (imageFile) formData.append('image', imageFile);

        try {
            const response = await updateUserProfile(user.id, formData);
            if (data.newPassword) {
                // The server ends every session when the password changes
                setPasswordChanged(true);
                return;
            }
            updateStoredUser({
                username: response.username ?? data.username,
                email: response.email ?? data.email,
                imagePath: response.imagePath ?? user.imagePath,
            });
            onSaved?.();
            onClose();
        } catch (saveError) {
            setError(saveError);
        }
    };

    const signInAgain = () => {
        clearSession();
        navigate('/login', { replace: true });
    };

    if (passwordChanged) {
        return (
            <Modal
                open
                onClose={signInAgain}
                title={t('staffProfile.title')}
                footer={<button type="button" onClick={signInAgain} className={BUTTON_PRIMARY}>{t('staffProfile.signInAgain')}</button>}
                size="sm"
            >
                <p className="flex items-start gap-3 text-body" role="status">
                    <CheckCircle className="mt-0.5 shrink-0 text-status-success" size={22} aria-hidden="true" />
                    {t('staffProfile.passwordChanged')}
                </p>
            </Modal>
        );
    }

    const imageSrc = previewUrl || assetUrl(user.imagePath);
    const describedBy = (name) => (errors[name] ? fieldId(`${name}-error`) : undefined);

    const footer = (
        <>
            <button type="button" onClick={onClose} className={BUTTON_SECONDARY} disabled={isSubmitting}>
                {t('staffProfile.cancel')}
            </button>
            <button type="submit" form={FORM_ID} disabled={isSubmitting} className={BUTTON_PRIMARY}>
                {isSubmitting ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                {t('staffProfile.save')}
            </button>
        </>
    );

    return (
        <Modal open onClose={onClose} title={t('staffProfile.title')} error={error} footer={footer}>
            <p className="mb-6 text-sm text-body">{t('staffProfile.subtitle')}</p>
            <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
                <div className="flex flex-col items-center">
                    <div className="relative">
                        <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-brand-light shadow-soft">
                            {imageSrc ? (
                                <img src={imageSrc} alt={t('staffProfile.photoAlt', { name: user.username })} className="h-full w-full object-cover" />
                            ) : (
                                <User size={48} className="text-brand" aria-hidden="true" />
                            )}
                        </div>
                        <label className="absolute bottom-0 right-0 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-soft transition-colors hover:bg-brand-dark focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2">
                            <Camera size={18} aria-hidden="true" />
                            <span className="sr-only">{t('profilePhoto.change')}</span>
                            <input
                                type="file"
                                className="sr-only"
                                accept={IMAGE_ACCEPT}
                                onChange={handleImageChange}
                                aria-invalid={imageError ? 'true' : undefined}
                                aria-describedby={[fieldId('photo-hint'), imageError ? fieldId('photo-error') : null].filter(Boolean).join(' ')}
                            />
                        </label>
                    </div>
                    <p id={fieldId('photo-hint')} className="mt-2 text-sm text-body">{t('profilePhoto.hint')}</p>
                    {imageError && <p id={fieldId('photo-error')} className={FIELD_ERROR} role="alert">{imageError}</p>}
                </div>

                <div className="space-y-4">
                    <RequiredNote />
                    <div>
                        <label htmlFor={fieldId('username')} className={`${LABEL} flex items-center gap-2`}>
                            <User size={14} className="text-brand" aria-hidden="true" />
                            <span>{t('staffProfile.username')}<RequiredMark /></span>
                        </label>
                        <input
                            id={fieldId('username')}
                            type="text"
                            aria-required="true"
                            autoComplete="username"
                            {...register('username')}
                            className={`${INPUT} ${errors.username ? INPUT_INVALID : ''}`}
                            placeholder={t('staffProfile.usernamePlaceholder')}
                            aria-invalid={errors.username ? 'true' : 'false'}
                            aria-describedby={describedBy('username')}
                        />
                        {errors.username && <p id={describedBy('username')} className={FIELD_ERROR}>{errors.username.message}</p>}
                    </div>
                    <div>
                        <label htmlFor={fieldId('email')} className={`${LABEL} flex items-center gap-2`}>
                            <Mail size={14} className="text-brand" aria-hidden="true" />
                            <span>{t('staffProfile.email')}<RequiredMark /></span>
                        </label>
                        <input
                            id={fieldId('email')}
                            type="email"
                            aria-required="true"
                            autoComplete="email"
                            {...register('email')}
                            className={`${INPUT} ${errors.email ? INPUT_INVALID : ''}`}
                            placeholder={t('staffProfile.emailPlaceholder')}
                            aria-invalid={errors.email ? 'true' : 'false'}
                            aria-describedby={describedBy('email')}
                        />
                        {errors.email && <p id={describedBy('email')} className={FIELD_ERROR}>{errors.email.message}</p>}
                    </div>
                </div>

                <fieldset className="border-t border-brand-light pt-6">
                    <legend className="flex items-center gap-2 pr-2 text-sm font-medium text-brand-dark">
                        <Lock size={16} className="text-brand" aria-hidden="true" />
                        {t('staffProfile.changePassword')}
                    </legend>
                    <p className="mb-4 text-sm text-body">{t('staffProfile.passwordHint')}</p>
                    <div className="space-y-4">
                        {[
                            ['currentPassword', 'staffProfile.currentPassword', 'current-password'],
                            ['newPassword', 'staffProfile.newPassword', 'new-password'],
                            ['confirmPassword', 'staffProfile.confirmPassword', 'new-password'],
                        ].map(([name, labelKey, autoComplete]) => (
                            <PasswordField
                                key={name}
                                id={fieldId(name)}
                                label={t(labelKey)}
                                registration={register(name)}
                                error={errors[name]}
                                errorId={fieldId(`${name}-error`)}
                                hintId={name === 'newPassword' ? fieldId('password-policy') : undefined}
                                visible={visible[name]}
                                onToggle={() => toggle(name)}
                                toggleLabel={t(visible[name] ? 'staffProfile.hidePassword' : 'staffProfile.showPassword', { field: t(labelKey) })}
                                autoComplete={autoComplete}
                            />
                        ))}
                    </div>
                    <p id={fieldId('password-policy')} className="mt-3 text-sm text-body">{t('staffProfile.passwordPolicy')}</p>
                </fieldset>
            </form>
        </Modal>
    );
};

/**
 * Lets a signed-in staff member edit their own username, email, photo and password.
 *   onSaved  optional () => void, called after a save that did not change the password (the page
 *            shows the confirmation; a password change shows its own sign-in-again message)
 */
const StaffProfileModal = ({ isOpen, onClose, onSaved, user }) => (
    isOpen && user ? <StaffProfileDialog onClose={onClose} onSaved={onSaved} user={user} /> : null
);

export default StaffProfileModal;
