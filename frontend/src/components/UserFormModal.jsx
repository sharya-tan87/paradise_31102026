import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Save, Loader2, Eye, EyeOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, ICON_BUTTON, INPUT, INPUT_INVALID, LABEL } from './ui/styles';

const ROLES = ['admin', 'manager', 'dentist', 'staff', 'patient'];
const FORM_ID = 'user-form';
const PASSWORD_MAX_BYTES = 72; // bcrypt limit, enforced by the server as well

const emptyUser = { username: '', email: '', password: '', role: 'staff', firstName: '', lastName: '' };

// Mirrors the server's single password policy (backend/utils/passwordGenerator.js).
const passwordRule = (t) => yup.string()
    .min(8, t('adminTools.userForm.errors.passwordPolicy'))
    .matches(/[a-z]/, t('adminTools.userForm.errors.passwordPolicy'))
    .matches(/[A-Z]/, t('adminTools.userForm.errors.passwordPolicy'))
    .matches(/\d/, t('adminTools.userForm.errors.passwordPolicy'))
    .test('max-bytes', t('adminTools.userForm.errors.passwordTooLong'), (value) => !value || new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES);

// Own account: no password field. Editing someone else: optional new password. Creating: required.
const passwordField = (t, isEditMode, isOwnAccount) => {
    if (isOwnAccount) return yup.string();
    if (isEditMode) return passwordRule(t).transform((value) => value || undefined).optional();
    return passwordRule(t).required(t('adminTools.userForm.errors.passwordRequired'));
};

const buildSchema = (t, isEditMode, roleOptions, isOwnAccount) => yup.object({
    username: isEditMode
        ? yup.string()
        : yup.string()
            .trim()
            .required(t('adminTools.userForm.errors.usernameRequired'))
            .matches(/^[A-Za-z0-9._-]{3,50}$/, t('adminTools.userForm.errors.usernameFormat')),
    email: yup.string()
        .trim()
        .required(t('adminTools.userForm.errors.emailRequired'))
        .email(t('adminTools.userForm.errors.emailFormat'))
        .max(100, t('adminTools.userForm.errors.tooLong', { max: 100 })),
    password: passwordField(t, isEditMode, isOwnAccount),
    role: isOwnAccount
        ? yup.string()
        : yup.string().oneOf(roleOptions, t('adminTools.userForm.errors.roleRequired')).required(t('adminTools.userForm.errors.roleRequired')),
    firstName: yup.string().trim().max(100, t('adminTools.userForm.errors.tooLong', { max: 100 })),
    lastName: yup.string().trim().max(100, t('adminTools.userForm.errors.tooLong', { max: 100 }))
});

/**
 * Create / edit a user account.
 * `allowedRoles` are the roles the current user may assign. `isOwnAccount` hides the role and
 * password controls: nobody may change their own role or reset their own password here.
 */
const UserFormModal = ({ isOpen, onClose, onSubmit, initialData, isLoading, allowedRoles, isOwnAccount = false, error }) => {
    const { t } = useTranslation();
    const isEditMode = Boolean(initialData?.id);
    const [showPassword, setShowPassword] = useState(false);

    // Mask the password again whenever the form closes: after a save the parent closes it without handleClose
    const [wasOpen, setWasOpen] = useState(isOpen);
    if (wasOpen !== isOpen) {
        setWasOpen(isOpen);
        if (!isOpen) setShowPassword(false);
    }

    const roleOptions = useMemo(() => ROLES.filter(role => allowedRoles.includes(role)), [allowedRoles]);
    const schema = useMemo(() => buildSchema(t, isEditMode, roleOptions, isOwnAccount), [t, isEditMode, roleOptions, isOwnAccount]);

    const { register, handleSubmit, reset, formState: { errors } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: emptyUser
    });

    useEffect(() => {
        if (!isOpen) return;
        reset(initialData ? {
            username: initialData.username || '',
            email: initialData.email || '',
            password: '',
            role: initialData.role || roleOptions[0] || '',
            firstName: initialData.firstName || '',
            lastName: initialData.lastName || ''
        } : { ...emptyUser, role: roleOptions.includes('staff') ? 'staff' : roleOptions[0] || '' });
    }, [isOpen, initialData, roleOptions, reset]);

    const handleClose = onClose;

    const submit = ({ username, password, role, ...rest }) => {
        const payload = { ...rest, firstName: rest.firstName || null, lastName: rest.lastName || null };
        if (!isEditMode) {
            onSubmit({ ...payload, username, password, role });
            return;
        }
        onSubmit({
            ...payload,
            // The server rejects changes to one's own role or password from user administration.
            ...(isOwnAccount ? {} : { role }),
            ...(password && !isOwnAccount ? { password } : {})
        });
    };

    // Username and password are required only when creating; email and role always (role is hidden on one's own account).
    const isRequired = (name) => ['email', 'role'].includes(name) || (!isEditMode && ['username', 'password'].includes(name));

    const fieldProps = (name) => ({
        id: `user-${name}`,
        'aria-required': isRequired(name) ? 'true' : undefined,
        'aria-invalid': Boolean(errors[name]),
        'aria-describedby': errors[name] ? `user-${name}-error` : undefined,
        ...register(name)
    });

    const renderError = (name) => errors[name] && (
        <p id={`user-${name}-error`} className={FIELD_ERROR}>{errors[name].message}</p>
    );

    const inputClass = (name) => `${INPUT} ${errors[name] ? INPUT_INVALID : ''}`;

    return (
        <Modal
            open={isOpen}
            onClose={handleClose}
            title={isEditMode ? t('adminTools.userForm.editTitle') : t('adminTools.userForm.createTitle')}
            error={error}
            footer={(
                <>
                    <button type="button" onClick={handleClose} className={BUTTON_SECONDARY}>{t('adminTools.modal.cancel')}</button>
                    <button type="submit" form={FORM_ID} disabled={isLoading} className={BUTTON_PRIMARY}>
                        {isLoading ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                        {isEditMode ? t('adminTools.userForm.save') : t('adminTools.userForm.create')}
                    </button>
                </>
            )}
        >
            <form id={FORM_ID} onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
                <p className="text-sm text-body">{t('common.requiredNote')}</p>
                <div>
                    <label htmlFor="user-username" className={LABEL}>{t('adminTools.userForm.username')}{!isEditMode && <span aria-hidden="true"> *</span>}</label>
                    <input
                        type="text"
                        autoComplete="off"
                        disabled={isEditMode}
                        {...fieldProps('username')}
                        className={inputClass('username')}
                    />
                    {renderError('username')}
                    {isEditMode && <p className="mt-1 text-sm text-body/80">{t('adminTools.userForm.usernameLocked')}</p>}
                </div>

                <div>
                    <label htmlFor="user-email" className={LABEL}>{t('adminTools.userForm.email')}<span aria-hidden="true"> *</span></label>
                    <input type="email" autoComplete="off" {...fieldProps('email')} className={inputClass('email')} placeholder="user@example.com" />
                    {renderError('email')}
                </div>

                {isOwnAccount ? (
                    <p className="text-sm text-body/80">{t('adminTools.userForm.ownAccountLocked')}</p>
                ) : (
                    <div>
                        <label htmlFor="user-password" className={LABEL}>
                            {isEditMode
                                ? t('adminTools.userForm.passwordOptional')
                                : <>{t('adminTools.userForm.password')}<span aria-hidden="true"> *</span></>}
                        </label>
                        <div className="flex gap-2">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                autoComplete="new-password"
                                {...fieldProps('password')}
                                className={inputClass('password')}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(prev => !prev)}
                                className={`${ICON_BUTTON} border border-brand-light shrink-0`}
                                aria-label={showPassword ? t('adminTools.userForm.hidePassword') : t('adminTools.userForm.showPassword')}
                                aria-controls="user-password"
                                aria-pressed={showPassword}
                            >
                                {showPassword ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                            </button>
                        </div>
                        {errors.password
                            ? renderError('password')
                            : <p className="mt-1 text-sm text-body/80">{t('adminTools.userForm.errors.passwordPolicy')}</p>}
                    </div>
                )}

                <div>
                    {isOwnAccount ? (
                        <>
                            <p className={LABEL}>{t('adminTools.userForm.role')}</p>
                            <p className="text-brand-dark">{t(`staffDashboard.role.${initialData.role}`)}</p>
                            <p className="mt-1 text-sm text-body/80">{t('adminTools.userForm.ownRoleLocked')}</p>
                        </>
                    ) : (
                        <>
                            <label htmlFor="user-role" className={LABEL}>{t('adminTools.userForm.role')}<span aria-hidden="true"> *</span></label>
                            <select {...fieldProps('role')} className={inputClass('role')}>
                                {roleOptions.map(role => (
                                    <option key={role} value={role}>{t(`staffDashboard.role.${role}`)}</option>
                                ))}
                            </select>
                            {renderError('role')}
                        </>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="user-firstName" className={LABEL}>{t('adminTools.userForm.firstName')}</label>
                        <input type="text" {...fieldProps('firstName')} className={inputClass('firstName')} />
                        {renderError('firstName')}
                    </div>
                    <div>
                        <label htmlFor="user-lastName" className={LABEL}>{t('adminTools.userForm.lastName')}</label>
                        <input type="text" {...fieldProps('lastName')} className={inputClass('lastName')} />
                        {renderError('lastName')}
                    </div>
                </div>
            </form>
        </Modal>
    );
};

export default UserFormModal;
