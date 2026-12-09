import React, { useEffect, useId, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { Save, Loader2, User, Award, GraduationCap, Stethoscope, Plus, Trash2, Clock, BadgeCheck, Camera, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, ICON_BUTTON, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { getDentistProfileByUserId, upsertDentistProfile, getServices, getSpecializations } from '../services/api';
import { IMAGE_ACCEPT, assetUrl, imageFileError, localeFor } from './clinical/format';
import { CLINIC_CLOSE, CLINIC_OPEN } from './clinical/appointments';
import businessConfig from '../config/business';

const FORM_ID = 'dentist-profile-form';
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const JSON_FIELDS = ['availableDays', 'workingHours', 'serviceIds', 'specializations', 'certificates', 'education'];
const OPEN_DAYS = WEEK_ORDER.filter((day) => !businessConfig.businessHours.closedDays.includes(day));

const DEFAULT_VALUES = {
    licenseNumber: '',
    specializations: [],
    certificates: [],
    education: [],
    experience: '',
    bio: '',
    bioTh: '',
    consultationFee: '',
    availableDays: OPEN_DAYS,
    workingHours: { start: CLINIC_OPEN, end: CLINIC_CLOSE },
    serviceIds: [],
};

const toFormValues = (profile) => ({
    licenseNumber: profile.licenseNumber || '',
    specializations: profile.specializations || [],
    certificates: profile.certificates || [],
    education: profile.education || [],
    experience: profile.experience || '',
    bio: profile.bio || '',
    bioTh: profile.bioTh || '',
    consultationFee: profile.consultationFee ?? '',
    availableDays: profile.availableDays || DEFAULT_VALUES.availableDays,
    workingHours: profile.workingHours || DEFAULT_VALUES.workingHours,
    serviceIds: profile.services?.map((service) => service.id) || [],
});

// Jan 7 2024 is a Sunday, so day index d maps to Jan (7 + d)
const weekdayLabel = (day, language) =>
    new Date(2024, 0, 7 + day).toLocaleDateString(localeFor(language), { weekday: 'short' });

const toggleValue = (values = [], value) =>
    (values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);

const Section = ({ icon, title, action = null, children }) => (
    <section className="rounded-xl border border-brand-light p-4">
        <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 font-medium text-brand-dark">
                <span className="text-brand" aria-hidden="true">{icon}</span>
                {title}
            </h3>
            {action}
        </div>
        {children}
    </section>
);

// Mounted per open and per dentist (keyed by userId): one dentist's data can never show in another's form
const DentistProfileDialog = ({ onClose, onSaved, userId, userName }) => {
    const { t, i18n } = useTranslation();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [services, setServices] = useState([]);
    const [specializations, setSpecializations] = useState([]);
    const [savedImagePath, setSavedImagePath] = useState(null);
    const [imageFile, setImageFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [imageError, setImageError] = useState(null);

    const { register, handleSubmit, reset, control, setValue, getValues, formState: { errors, isSubmitting } } = useForm({
        defaultValues: DEFAULT_VALUES,
    });
    const { fields: certFields, append: appendCert, remove: removeCert } = useFieldArray({ control, name: 'certificates' });
    const { fields: eduFields, append: appendEdu, remove: removeEdu } = useFieldArray({ control, name: 'education' });
    const [watchedDays, watchedServiceIds, watchedSpecializations] = useWatch({
        control,
        name: ['availableDays', 'serviceIds', 'specializations'],
    });

    useEffect(() => {
        let cancelled = false;
        const loadProfile = () => getDentistProfileByUserId(userId).catch((loadError) => {
            if (loadError?.status === 404) return null;
            throw loadError;
        });
        Promise.all([getServices({ active: true }), getSpecializations(), loadProfile()])
            .then(([servicesResponse, specializationsResponse, profile]) => {
                if (cancelled) return;
                setServices(Array.isArray(servicesResponse) ? servicesResponse : servicesResponse?.data || []);
                setSpecializations(Array.isArray(specializationsResponse) ? specializationsResponse : specializationsResponse?.data || []);
                if (profile) {
                    reset(toFormValues(profile));
                    setSavedImagePath(profile.imagePath || null);
                }
            })
            .catch((loadError) => {
                if (!cancelled) setError(loadError);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [userId, reset]);

    useEffect(() => () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
    }, [previewUrl]);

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
        Object.entries(data).forEach(([key, value]) => {
            if (JSON_FIELDS.includes(key)) formData.append(key, JSON.stringify(value));
            else formData.append(key, value ?? '');
        });
        if (imageFile) formData.append('image', imageFile);
        try {
            const saved = await upsertDentistProfile(userId, formData);
            onSaved?.(saved);
            onClose();
        } catch (saveError) {
            setError(saveError);
        }
    };

    const imageSrc = previewUrl || assetUrl(savedImagePath);
    const chipClass = (selected) =>
        `min-h-[44px] rounded-full px-4 text-sm font-medium transition-colors ${selected ? 'bg-brand text-white' : 'border border-brand-light bg-white text-body hover:border-brand'}`;

    const footer = (
        <>
            <button type="button" onClick={onClose} className={BUTTON_SECONDARY} disabled={isSubmitting}>
                {t('dentistProfile.cancel')}
            </button>
            <button type="submit" form={FORM_ID} disabled={isSubmitting || loading} className={BUTTON_PRIMARY}>
                {isSubmitting ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                {t('dentistProfile.save')}
            </button>
        </>
    );

    return (
        <Modal open onClose={onClose} title={`${t('dentistProfile.title')}${userName ? ` · ${userName}` : ''}`} error={error} footer={footer} size="xl">
            {loading ? (
                <div className="flex items-center justify-center py-20" role="status">
                    <Loader2 className="h-10 w-10 animate-spin text-brand" aria-hidden="true" />
                    <span className="sr-only">{t('dentistProfile.loading')}</span>
                </div>
            ) : (
                <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} className="space-y-6">
                    <div className="flex flex-col items-center">
                        <div className="relative">
                            <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-brand-light shadow-soft">
                                {imageSrc ? (
                                    <img src={imageSrc} alt={t('dentistProfile.photoAlt', { name: userName })} className="h-full w-full object-cover" />
                                ) : (
                                    <User size={64} className="text-brand" aria-hidden="true" />
                                )}
                            </div>
                            <label className="absolute bottom-0 right-0 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-soft transition-colors hover:bg-brand-dark focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2">
                                <Camera size={20} aria-hidden="true" />
                                <span className="sr-only">{t('profilePhoto.change')}</span>
                                <input type="file" className="sr-only" accept={IMAGE_ACCEPT} onChange={handleImageChange} />
                            </label>
                        </div>
                        <p className="mt-2 text-sm text-body">{t('profilePhoto.hint')}</p>
                        {imageError && <p className={FIELD_ERROR} role="alert">{imageError}</p>}
                    </div>

                    <Section icon={<BadgeCheck size={18} />} title={t('dentistProfile.section.basicInfo')}>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <div>
                                <label htmlFor={fieldId('licenseNumber')} className={LABEL}>{t('dentistProfile.form.licenseNumber')}</label>
                                <input id={fieldId('licenseNumber')} type="text" maxLength={50} {...register('licenseNumber')} className={INPUT} />
                            </div>
                            <div>
                                <label htmlFor={fieldId('consultationFee')} className={LABEL}>{t('dentistProfile.form.consultationFee')}</label>
                                <input
                                    id={fieldId('consultationFee')}
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    inputMode="decimal"
                                    {...register('consultationFee')}
                                    className={INPUT}
                                />
                            </div>
                        </div>
                    </Section>

                    <Section icon={<Award size={18} />} title={t('dentistProfile.section.specializations')}>
                        <div className="flex flex-wrap gap-2">
                            {specializations.map((spec) => {
                                const selected = (watchedSpecializations || []).includes(spec.value);
                                return (
                                    <button
                                        key={spec.value}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => setValue('specializations', toggleValue(watchedSpecializations, spec.value), { shouldDirty: true })}
                                        className={chipClass(selected)}
                                    >
                                        {i18n.language === 'th' ? spec.labelTh : spec.label}
                                    </button>
                                );
                            })}
                        </div>
                    </Section>

                    <Section icon={<Stethoscope size={18} />} title={t('dentistProfile.section.services')}>
                        <div className="grid max-h-48 grid-cols-1 gap-2 overflow-y-auto md:grid-cols-2 lg:grid-cols-3">
                            {services.map((service) => {
                                const checked = (watchedServiceIds || []).includes(service.id);
                                return (
                                    <label
                                        key={service.id}
                                        className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border p-2 transition-colors ${checked ? 'border-brand bg-brand-light/40' : 'border-brand-light hover:border-brand'}`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => setValue('serviceIds', toggleValue(watchedServiceIds, service.id), { shouldDirty: true })}
                                            className="h-4 w-4 accent-brand"
                                        />
                                        <span className="text-sm text-body">
                                            {i18n.language === 'th' && service.nameTh ? service.nameTh : service.name}
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                    </Section>

                    <Section
                        icon={<Award size={18} />}
                        title={t('dentistProfile.section.certificates')}
                        action={(
                            <button type="button" onClick={() => appendCert({ name: '', issuedBy: '', issuedDate: '', expiryDate: '' })} className={BUTTON_SECONDARY}>
                                <Plus size={16} aria-hidden="true" /> {t('dentistProfile.form.addCertificate')}
                            </button>
                        )}
                    >
                        <ul className="space-y-3">
                            {certFields.map((field, index) => (
                                <li key={field.id} className="grid grid-cols-1 gap-3 rounded-lg border border-brand-light p-3 md:grid-cols-[1fr_1fr_auto_auto_auto] md:items-end">
                                    <div>
                                        <label htmlFor={fieldId(`cert-name-${index}`)} className={LABEL}>{t('dentistProfile.form.certName')}</label>
                                        <input id={fieldId(`cert-name-${index}`)} {...register(`certificates.${index}.name`)} className={INPUT} />
                                    </div>
                                    <div>
                                        <label htmlFor={fieldId(`cert-issuer-${index}`)} className={LABEL}>{t('dentistProfile.form.issuedBy')}</label>
                                        <input id={fieldId(`cert-issuer-${index}`)} {...register(`certificates.${index}.issuedBy`)} className={INPUT} />
                                    </div>
                                    <div>
                                        <label htmlFor={fieldId(`cert-issued-${index}`)} className={LABEL}>{t('dentistProfile.form.issuedDate')}</label>
                                        <input id={fieldId(`cert-issued-${index}`)} type="date" {...register(`certificates.${index}.issuedDate`)} className={INPUT} />
                                    </div>
                                    <div>
                                        <label htmlFor={fieldId(`cert-expiry-${index}`)} className={LABEL}>{t('dentistProfile.form.expiryDate')}</label>
                                        <input id={fieldId(`cert-expiry-${index}`)} type="date" {...register(`certificates.${index}.expiryDate`)} className={INPUT} />
                                    </div>
                                    <button type="button" onClick={() => removeCert(index)} className={`${ICON_BUTTON} hover:!bg-white hover:!text-status-danger`} aria-label={t('dentistProfile.form.removeCertificate')}>
                                        <Trash2 size={18} aria-hidden="true" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                        {certFields.length === 0 && <p className="py-4 text-center text-sm text-body">{t('dentistProfile.form.noCertificates')}</p>}
                    </Section>

                    <Section
                        icon={<GraduationCap size={18} />}
                        title={t('dentistProfile.section.education')}
                        action={(
                            <button type="button" onClick={() => appendEdu({ degree: '', institution: '', year: '' })} className={BUTTON_SECONDARY}>
                                <Plus size={16} aria-hidden="true" /> {t('dentistProfile.form.addEducation')}
                            </button>
                        )}
                    >
                        <ul className="space-y-3">
                            {eduFields.map((field, index) => (
                                <li key={field.id} className="grid grid-cols-1 gap-3 rounded-lg border border-brand-light p-3 md:grid-cols-[1fr_2fr_8rem_auto] md:items-end">
                                    <div>
                                        <label htmlFor={fieldId(`edu-degree-${index}`)} className={LABEL}>{t('dentistProfile.form.degree')}</label>
                                        <input id={fieldId(`edu-degree-${index}`)} {...register(`education.${index}.degree`)} className={INPUT} />
                                    </div>
                                    <div>
                                        <label htmlFor={fieldId(`edu-institution-${index}`)} className={LABEL}>{t('dentistProfile.form.institution')}</label>
                                        <input id={fieldId(`edu-institution-${index}`)} {...register(`education.${index}.institution`)} className={INPUT} />
                                    </div>
                                    <div>
                                        <label htmlFor={fieldId(`edu-year-${index}`)} className={LABEL}>{t('dentistProfile.form.year')}</label>
                                        <input id={fieldId(`edu-year-${index}`)} type="number" min="1900" max="2100" {...register(`education.${index}.year`)} className={INPUT} />
                                    </div>
                                    <button type="button" onClick={() => removeEdu(index)} className={`${ICON_BUTTON} hover:!bg-white hover:!text-status-danger`} aria-label={t('dentistProfile.form.removeEducation')}>
                                        <Trash2 size={18} aria-hidden="true" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                        {eduFields.length === 0 && <p className="py-4 text-center text-sm text-body">{t('dentistProfile.form.noEducation')}</p>}
                    </Section>

                    <Section icon={<Clock size={18} />} title={t('dentistProfile.section.schedule')}>
                        <fieldset className="mb-4">
                            <legend className={LABEL}>{t('dentistProfile.form.availableDays')}</legend>
                            <div className="flex flex-wrap gap-2">
                                {WEEK_ORDER.map((day) => {
                                    const selected = (watchedDays || []).includes(day);
                                    return (
                                        <button
                                            key={day}
                                            type="button"
                                            aria-pressed={selected}
                                            onClick={() => setValue('availableDays', toggleValue(watchedDays, day).sort((a, b) => a - b), { shouldDirty: true })}
                                            className={`min-h-[44px] min-w-[3.5rem] rounded-lg px-3 font-medium transition-colors ${selected ? 'bg-brand text-white' : 'border border-brand-light bg-white text-body hover:border-brand'}`}
                                        >
                                            {weekdayLabel(day, i18n.language)}
                                        </button>
                                    );
                                })}
                            </div>
                        </fieldset>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label htmlFor={fieldId('start')} className={LABEL}>{t('dentistProfile.form.startTime')}</label>
                                <input id={fieldId('start')} type="time" {...register('workingHours.start')} className={INPUT} />
                            </div>
                            <div>
                                <label htmlFor={fieldId('end')} className={LABEL}>{t('dentistProfile.form.endTime')}</label>
                                <input
                                    id={fieldId('end')}
                                    type="time"
                                    {...register('workingHours.end', {
                                        // Same rule as the server: the day must end after it starts ("HH:mm" compares as text)
                                        validate: (end) => !end || !getValues('workingHours.start') || end > getValues('workingHours.start')
                                            || t('dentistProfile.errors.hoursOrder'),
                                    })}
                                    aria-invalid={Boolean(errors.workingHours?.end)}
                                    aria-describedby={errors.workingHours?.end ? fieldId('end-error') : undefined}
                                    className={`${INPUT} ${errors.workingHours?.end ? INPUT_INVALID : ''}`}
                                />
                                {errors.workingHours?.end && (
                                    <p id={fieldId('end-error')} className={FIELD_ERROR}>{errors.workingHours.end.message}</p>
                                )}
                            </div>
                        </div>
                    </Section>

                    <Section icon={<FileText size={18} />} title={t('dentistProfile.section.bio')}>
                        <div className="space-y-4">
                            <div>
                                <label htmlFor={fieldId('bio')} className={LABEL}>{t('dentistProfile.form.bioEn')}</label>
                                <textarea id={fieldId('bio')} {...register('bio')} rows={3} maxLength={5000} className={`${INPUT} resize-none`} placeholder={t('dentistProfile.form.bioPlaceholder')} />
                            </div>
                            <div>
                                <label htmlFor={fieldId('bioTh')} className={LABEL}>{t('dentistProfile.form.bioTh')}</label>
                                <textarea id={fieldId('bioTh')} {...register('bioTh')} rows={3} maxLength={5000} className={`${INPUT} resize-none`} placeholder={t('dentistProfile.form.bioPlaceholder')} />
                            </div>
                            <div>
                                <label htmlFor={fieldId('experience')} className={LABEL}>{t('dentistProfile.form.experience')}</label>
                                <textarea id={fieldId('experience')} {...register('experience')} rows={3} maxLength={5000} className={`${INPUT} resize-none`} placeholder={t('dentistProfile.form.experiencePlaceholder')} />
                            </div>
                        </div>
                    </Section>
                </form>
            )}
        </Modal>
    );
};

/**
 * Dentist profile editor (admin, manager, or the dentist themself).
 * Props: isOpen, onClose, userId, userName, onSaved? (called with the saved profile).
 */
const DentistProfileModal = ({ isOpen, userId, ...props }) => (
    isOpen && userId ? <DentistProfileDialog key={userId} userId={userId} {...props} /> : null
);

export default DentistProfileModal;
