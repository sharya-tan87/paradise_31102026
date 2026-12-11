import React, { useEffect, useId, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { User, Phone, AlertCircle, Heart, Smile, Loader2, KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { todayLocal } from '../utils/date';
import { isValidThaiPhone } from '../utils/phone';
import { parseDateOnly, personName, toDateOnly } from './clinical/format';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { RequiredMark, RequiredNote } from './forms/RequiredMark';

const TITLES = [
    { value: 'Mr.', labelKey: 'patientForm.options.mr' },
    { value: 'Ms.', labelKey: 'patientForm.options.ms' },
    { value: 'Mrs.', labelKey: 'patientForm.options.mrs' },
    { value: 'Dr.', labelKey: 'patientForm.options.dr' },
];
const GENDERS = ['male', 'female', 'other'];

const OPTIONAL_TEXT_FIELDS = [
    'email', 'address', 'emergencyContactName', 'emergencyContactPhone',
    'dentalComplaint', 'lastDentalVisit', 'medicalHistory', 'allergies', 'currentMedications',
];
const PATIENT_FIELDS = ['title', 'firstName', 'lastName', 'dateOfBirth', 'gender', 'phone', ...OPTIONAL_TEXT_FIELDS];

const EMPTY_PATIENT = PATIENT_FIELDS.reduce((values, field) => ({ ...values, [field]: '' }), {});

/** Form values for a patient record: only editable fields, date of birth as YYYY-MM-DD. */
const toFormValues = (patient, defaults) => {
    const values = { ...EMPTY_PATIENT, title: 'Mr.', gender: 'male', ...defaults };
    PATIENT_FIELDS.forEach((field) => {
        if (patient?.[field] !== undefined && patient[field] !== null) values[field] = patient[field];
    });
    values.dateOfBirth = toDateOnly(values.dateOfBirth);
    return values;
};

const buildSchema = (t) => yup.object({
    title: yup.string().oneOf(TITLES.map((title) => title.value), t('patientForm.validation.titleRequired')).required(t('patientForm.validation.titleRequired')),
    firstName: yup.string().trim().required(t('patientForm.validation.firstNameRequired')).max(100, t('patientForm.validation.tooLong')),
    lastName: yup.string().trim().required(t('patientForm.validation.lastNameRequired')).max(100, t('patientForm.validation.tooLong')),
    dateOfBirth: yup.string()
        .required(t('patientForm.validation.dobRequired'))
        .test('valid-date', t('patientForm.validation.dobInvalid'), (value) => !value || Boolean(parseDateOnly(value)))
        .test('not-future', t('patientForm.validation.dobFuture'), (value) => !value || value <= todayLocal()),
    gender: yup.string().oneOf(GENDERS, t('patientForm.validation.genderRequired')).required(t('patientForm.validation.genderRequired')),
    phone: yup.string().trim()
        .required(t('patientForm.validation.phoneRequired'))
        .test('thai-phone', t('patientForm.validation.phoneInvalid'), (value) => !value || isValidThaiPhone(value)),
    email: yup.string().trim().email(t('patientForm.validation.emailInvalid')),
    emergencyContactPhone: yup.string().trim()
        .test('thai-phone', t('patientForm.validation.phoneInvalid'), (value) => !value || isValidThaiPhone(value)),
    address: yup.string().trim(),
    emergencyContactName: yup.string().trim(),
    dentalComplaint: yup.string().trim(),
    lastDentalVisit: yup.string().trim(),
    medicalHistory: yup.string().trim(),
    allergies: yup.string().trim(),
    currentMedications: yup.string().trim(),
    // Portal login account (only when the form is given `portalLink`); '' = not linked
    userId: yup.string(),
}).noUnknown();

const SECTION_ICON = 'h-5 w-5 text-brand';

const Section = ({ icon, title, children }) => (
    <fieldset className="rounded-xl border border-brand-light p-4">
        <legend className="flex items-center gap-2 px-2 text-base font-medium text-brand-dark">
            {icon}
            {title}
        </legend>
        {children}
    </fieldset>
);

const PortalAccountField = ({ id, portalLink, registration }) => {
    const { t } = useTranslation();
    const { loading, userId, accounts } = portalLink;
    const unavailable = !loading && (userId === undefined || !accounts);
    const options = accounts || [];
    // Keep the current link selectable even if that account is missing from the list
    const missingCurrent = userId && !options.some((account) => account.id === userId);
    const hintId = `${id}-hint`;

    return (
        <div>
            <label htmlFor={id} className={LABEL}>{t('patientForm.fields.portalAccount')}</label>
            <select
                id={id}
                {...registration}
                disabled={loading || unavailable}
                aria-describedby={hintId}
                className={INPUT}
            >
                <option value="">{t('patientForm.portal.notLinked')}</option>
                {missingCurrent && <option value={userId}>{t('patientForm.portal.currentAccount')}</option>}
                {options.map((account) => (
                    <option key={account.id} value={account.id}>
                        {[personName({ firstName: account.firstName, lastName: account.lastName }), account.username, account.email]
                            .filter(Boolean)
                            .join(' · ')}
                    </option>
                ))}
            </select>
            <p id={hintId} className={`mt-1 text-sm ${unavailable ? 'text-status-danger' : 'text-body'}`}>
                {loading && t('patientForm.portal.loading')}
                {unavailable && t('patientForm.portal.loadFailed')}
                {!loading && !unavailable && t('patientForm.portal.hint')}
            </p>
        </div>
    );
};

/**
 * Patient record form shared by the patient list and the appointment flows.
 * `onSubmit` receives only patient fields (no hn/id), with dateOfBirth as YYYY-MM-DD.
 * `compact` shows identity and contact sections only (quick registration).
 * `portalLink` (see portal/usePatientPortalLink) adds a "portal account" select; `userId`
 * (an account id or null to unlink) is then included only when staff changed the link.
 * `formId` puts the actions outside the form: the form gets that id and renders no buttons, so the
 * caller can place Cancel / Save in a Modal `footer` (submit with <button type="submit" form={formId}>).
 */
const PatientForm = ({
    initialData = null,
    defaultValues = null,
    onSubmit,
    onCancel,
    isLoading = false,
    compact = false,
    submitLabel,
    cancelLabel,
    portalLink = null,
    formId,
}) => {
    const { t } = useTranslation();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;
    const schema = useMemo(() => buildSchema(t), [t]);

    const { register, handleSubmit, setValue, formState: { errors } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: { ...toFormValues(initialData, defaultValues), ...(portalLink ? { userId: '' } : {}) },
    });

    // The current link arrives after the form opened; show it unless staff already picked one
    const linkedUserId = portalLink?.userId;
    const accountsLoaded = Array.isArray(portalLink?.accounts);
    const [portalTouched, setPortalTouched] = useState(false);
    useEffect(() => {
        if (linkedUserId === undefined || portalTouched) return;
        setValue('userId', linkedUserId || '');
    }, [linkedUserId, accountsLoaded, portalTouched, setValue]);
    const portalRegistration = register('userId', {
        onChange: () => {
            setPortalTouched(true);
        },
    });

    const submit = (values) => {
        const { userId, ...patient } = values;
        const linkKnown = Boolean(portalLink) && linkedUserId !== undefined && Array.isArray(portalLink.accounts);
        const linkChanged = linkKnown && (userId || null) !== (linkedUserId || null);
        return onSubmit(linkChanged ? { ...patient, userId: userId || null } : patient);
    };

    const inputClass = (name) => `${INPUT} ${errors[name] ? INPUT_INVALID : ''}`;
    const errorProps = (name) => ({
        'aria-invalid': errors[name] ? 'true' : 'false',
        'aria-describedby': errors[name] ? `${fieldId(name)}-error` : undefined,
    });
    const fieldError = (name) => errors[name] && (
        <p id={`${fieldId(name)}-error`} className={FIELD_ERROR}>{errors[name].message}</p>
    );

    const textField = (name, labelKey, { type = 'text', required = false, placeholder, autoComplete } = {}) => (
        <div>
            <label htmlFor={fieldId(name)} className={LABEL}>
                {t(labelKey)}{required && <RequiredMark />}
            </label>
            <input
                id={fieldId(name)}
                type={type}
                aria-required={required ? 'true' : undefined}
                placeholder={placeholder}
                autoComplete={autoComplete}
                {...register(name)}
                className={inputClass(name)}
                {...errorProps(name)}
            />
            {fieldError(name)}
        </div>
    );

    const textArea = (name, labelKey, placeholderKey) => (
        <div>
            <label htmlFor={fieldId(name)} className={LABEL}>{t(labelKey)}</label>
            <textarea
                id={fieldId(name)}
                rows={2}
                placeholder={placeholderKey ? t(placeholderKey) : undefined}
                {...register(name)}
                className={inputClass(name)}
            />
        </div>
    );

    return (
        <form id={formId} onSubmit={handleSubmit(submit)} className="space-y-6" noValidate>
            <RequiredNote />
            <Section icon={<User className={SECTION_ICON} aria-hidden="true" />} title={t('patientForm.sections.personalInfo')}>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                    <div className="md:col-span-3">
                        <label htmlFor={fieldId('title')} className={LABEL}>
                            {t('patientForm.fields.title')}<RequiredMark />
                        </label>
                        <select id={fieldId('title')} {...register('title')} className={inputClass('title')} aria-required="true" {...errorProps('title')}>
                            {TITLES.map((title) => (
                                <option key={title.value} value={title.value}>{t(title.labelKey)}</option>
                            ))}
                        </select>
                        {fieldError('title')}
                    </div>
                    <div className="md:col-span-9 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {textField('firstName', 'patientForm.fields.firstName', { required: true, autoComplete: 'off' })}
                        {textField('lastName', 'patientForm.fields.lastName', { required: true, autoComplete: 'off' })}
                    </div>
                    <div className="md:col-span-6">
                        <label htmlFor={fieldId('dateOfBirth')} className={LABEL}>
                            {t('patientForm.fields.dateOfBirth')}<RequiredMark />
                        </label>
                        <input
                            id={fieldId('dateOfBirth')}
                            type="date"
                            aria-required="true"
                            max={todayLocal()}
                            {...register('dateOfBirth')}
                            className={inputClass('dateOfBirth')}
                            {...errorProps('dateOfBirth')}
                        />
                        {fieldError('dateOfBirth')}
                    </div>
                    <fieldset className="md:col-span-6" {...errorProps('gender')}>
                        <legend id={fieldId('gender-legend')} className={LABEL}>
                            {t('patientForm.fields.gender')}<RequiredMark />
                        </legend>
                        <div className="flex flex-wrap gap-4" role="radiogroup" aria-labelledby={fieldId('gender-legend')} aria-required="true">
                            {GENDERS.map((gender) => (
                                <label key={gender} className="flex min-h-[44px] items-center gap-2 text-body">
                                    <input type="radio" value={gender} {...register('gender')} className="h-4 w-4 accent-brand" />
                                    {t(`patientForm.options.${gender}`)}
                                </label>
                            ))}
                        </div>
                        {fieldError('gender')}
                    </fieldset>
                </div>
            </Section>

            <Section icon={<Phone className={SECTION_ICON} aria-hidden="true" />} title={t('patientForm.sections.contactInfo')}>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {textField('phone', 'patientForm.fields.phone', { type: 'tel', required: true, placeholder: '081-234-5678', autoComplete: 'off' })}
                    {textField('email', 'patientForm.fields.email', { type: 'email', autoComplete: 'off' })}
                    {!compact && <div className="md:col-span-2">{textArea('address', 'patientForm.fields.address')}</div>}
                </div>
            </Section>

            {!compact && (
                <>
                    <Section icon={<AlertCircle className={SECTION_ICON} aria-hidden="true" />} title={t('patientForm.sections.emergencyContact')}>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            {textField('emergencyContactName', 'patientForm.fields.contactName', { autoComplete: 'off' })}
                            {textField('emergencyContactPhone', 'patientForm.fields.contactPhone', { type: 'tel', autoComplete: 'off' })}
                        </div>
                    </Section>

                    <Section icon={<Smile className={SECTION_ICON} aria-hidden="true" />} title={t('patientForm.sections.dentalInfo')}>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <div className="md:col-span-2">
                                {textField('dentalComplaint', 'patientForm.fields.dentalComplaint', { placeholder: t('patientForm.placeholders.dentalComplaint') })}
                            </div>
                            {textField('lastDentalVisit', 'patientForm.fields.lastDentalVisit', { placeholder: t('patientForm.placeholders.lastDentalVisit') })}
                        </div>
                    </Section>

                    <Section icon={<Heart className={SECTION_ICON} aria-hidden="true" />} title={t('patientForm.sections.medicalInfo')}>
                        <div className="space-y-4">
                            {textArea('medicalHistory', 'patientForm.fields.medicalHistory', 'patientForm.placeholders.medicalHistory')}
                            {textArea('allergies', 'patientForm.fields.allergies', 'patientForm.placeholders.allergies')}
                            {textArea('currentMedications', 'patientForm.fields.currentMedications', 'patientForm.placeholders.medications')}
                        </div>
                    </Section>
                </>
            )}

            {portalLink && (
                <Section icon={<KeyRound className={SECTION_ICON} aria-hidden="true" />} title={t('patientForm.sections.portalAccount')}>
                    <PortalAccountField
                        id={fieldId('userId')}
                        portalLink={portalLink}
                        registration={portalRegistration}
                    />
                </Section>
            )}

            {!formId && (
                <div className="flex flex-col-reverse gap-3 border-t border-brand-light pt-4 sm:flex-row sm:justify-end">
                    <button type="button" onClick={onCancel} className={BUTTON_SECONDARY} disabled={isLoading}>
                        {cancelLabel || t('common.cancel')}
                    </button>
                    <button type="submit" disabled={isLoading} className={BUTTON_PRIMARY}>
                        {isLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                        {submitLabel || t('common.save')}
                    </button>
                </div>
            )}
        </form>
    );
};

export default PatientForm;
