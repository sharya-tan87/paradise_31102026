import React, { useEffect, useId, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Loader2, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { PROCEDURE_CODES } from '../config/procedureCodes';
import { getDentists } from '../services/api';
import { todayLocal } from '../utils/date';
import { formatCurrency, personName, toDateOnly } from './clinical/format';
import { TREATMENT_STATUSES, getStatusDefinition } from './clinical/status';

const FORM_ID = 'treatment-form';
const TOOTH_NUMBERS = Array.from({ length: 32 }, (_, index) => index + 1);

const roundMoney = (value) => Math.round(Number(value) * 100) / 100;

const proceduresTotal = (codes) => roundMoney(codes.reduce((sum, code) => {
    const procedure = PROCEDURE_CODES.find((item) => item.code === code);
    return sum + (procedure ? procedure.price : 0);
}, 0));

const toFormValues = (treatment) => ({
    treatmentDate: toDateOnly(treatment?.treatmentDate) || todayLocal(),
    status: treatment?.status || 'planned',
    procedureCodes: treatment?.procedureCodes || [],
    toothNumbers: treatment?.toothNumbers || [],
    description: treatment?.description || '',
    clinicalNotes: treatment?.clinicalNotes || '',
    estimatedCost: treatment ? Number(treatment.estimatedCost) || 0 : 0,
    performedBy: treatment?.performedBy || '',
});

// Mounted only while open, so every open starts from `initialData` with no leftover state
const TreatmentFormDialog = ({ onClose, onSubmit, initialData, patient, isViewMode, requireDentist }) => {
    const { t, i18n } = useTranslation();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;
    const [submitError, setSubmitError] = useState(null);
    const [dentists, setDentists] = useState([]);

    const isEdit = Boolean(initialData) && !isViewMode;
    const isInvoiced = Boolean(initialData?.invoiceId);

    const schema = useMemo(() => yup.object({
        treatmentDate: yup.string().required(t('treatmentForm.errors.dateRequired')),
        status: yup.string().oneOf(TREATMENT_STATUSES).required(),
        procedureCodes: yup.array().of(yup.string()).min(1, t('treatmentForm.errors.procedureRequired')),
        toothNumbers: yup.array().of(yup.number()),
        description: yup.string().max(2000, t('treatmentForm.errors.tooLong')),
        clinicalNotes: yup.string().max(5000, t('treatmentForm.errors.tooLong')),
        estimatedCost: yup.number()
            .typeError(t('treatmentForm.errors.costInvalid'))
            .min(0, t('treatmentForm.errors.costNegative'))
            .required(t('treatmentForm.errors.costInvalid')),
        performedBy: requireDentist
            ? yup.string().required(t('treatmentForm.errors.dentistRequired'))
            : yup.string(),
    }), [t, requireDentist]);

    const { register, handleSubmit, control, setValue, getValues, formState: { errors, isSubmitting, dirtyFields } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: toFormValues(initialData),
    });

    useEffect(() => {
        if (!requireDentist || isViewMode) return undefined;
        let cancelled = false;
        getDentists()
            .then((response) => {
                if (!cancelled) setDentists(response?.data || []);
            })
            .catch((error) => {
                if (!cancelled) setSubmitError(error);
            });
        return () => {
            cancelled = true;
        };
    }, [requireDentist, isViewMode]);

    // The dentist <select> mounts before its options arrive, so the browser drops the preset value;
    // re-apply it once the options exist so an edit shows (and keeps) the treating dentist.
    useEffect(() => {
        if (dentists.length === 0) return;
        const current = getValues('performedBy');
        if (current) setValue('performedBy', current);
    }, [dentists, getValues, setValue]);

    // New records: the estimate follows the selected procedures until the user edits it
    const changeProcedures = (field, codes) => {
        field.onChange(codes);
        if (!initialData && !dirtyFields.estimatedCost) setValue('estimatedCost', proceduresTotal(codes));
    };

    const submit = async (values) => {
        setSubmitError(null);
        const payload = {
            treatmentDate: values.treatmentDate,
            status: values.status,
            procedureCodes: values.procedureCodes,
            toothNumbers: values.toothNumbers,
            description: values.description.trim(),
            clinicalNotes: values.clinicalNotes.trim(),
            estimatedCost: roundMoney(values.estimatedCost),
        };
        if (values.performedBy) payload.performedBy = values.performedBy;
        try {
            await onSubmit(payload);
        } catch (error) {
            setSubmitError(error);
        }
    };

    const titleKey = isViewMode ? 'treatmentForm.viewTitle' : isEdit ? 'treatmentForm.editTitle' : 'treatmentForm.newTitle';
    const inputClass = (name) => `${INPUT} ${errors[name] ? INPUT_INVALID : ''}`;
    const fieldError = (name) => errors[name] && (
        <p id={`${fieldId(name)}-error`} className={FIELD_ERROR}>{errors[name].message}</p>
    );
    const describedBy = (name) => (errors[name] ? `${fieldId(name)}-error` : undefined);
    const showDentistSelect = requireDentist && !isViewMode;

    const footer = (
        <>
            <button type="button" onClick={onClose} className={BUTTON_SECONDARY} disabled={isSubmitting}>
                {isViewMode ? t('treatmentForm.close') : t('common.cancel')}
            </button>
            {!isViewMode && (
                <button type="submit" form={FORM_ID} disabled={isSubmitting} className={BUTTON_PRIMARY}>
                    {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                    {t('treatmentForm.save')}
                </button>
            )}
        </>
    );

    return (
        <Modal open onClose={onClose} title={t(titleKey)} error={submitError} footer={footer} size="xl">
            <p className="mb-5 text-sm text-body">
                {t('treatmentForm.patient')}: <span className="font-medium text-brand-dark">{personName(patient)}</span> ({patient?.hn})
                {isViewMode && initialData?.dentist && (
                    <> · {t('treatmentForm.performedBy')}: <span className="font-medium text-brand-dark">{personName(initialData.dentist)}</span></>
                )}
            </p>

            <form id={FORM_ID} onSubmit={handleSubmit(submit)} className="space-y-6" noValidate>
                <fieldset disabled={isViewMode} className="space-y-6">
                    <div className={`grid grid-cols-1 gap-6 ${showDentistSelect ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
                        <div>
                            <label htmlFor={fieldId('treatmentDate')} className={LABEL}>{t('treatmentForm.date')}</label>
                            <input
                                id={fieldId('treatmentDate')}
                                type="date"
                                {...register('treatmentDate')}
                                className={inputClass('treatmentDate')}
                                aria-describedby={describedBy('treatmentDate')}
                            />
                            {fieldError('treatmentDate')}
                        </div>
                        <div>
                            <label htmlFor={fieldId('status')} className={LABEL}>{t('treatmentForm.statusLabel')}</label>
                            <select id={fieldId('status')} {...register('status')} className={inputClass('status')}>
                                {TREATMENT_STATUSES.map((status) => (
                                    <option key={status} value={status}>{t(getStatusDefinition('treatment', status).labelKey)}</option>
                                ))}
                            </select>
                        </div>
                        {showDentistSelect && (
                            <div>
                                <label htmlFor={fieldId('performedBy')} className={LABEL}>
                                    {t('treatmentForm.performedBy')}<span aria-hidden="true"> *</span>
                                </label>
                                <select
                                    id={fieldId('performedBy')}
                                    {...register('performedBy')}
                                    className={inputClass('performedBy')}
                                    aria-describedby={describedBy('performedBy')}
                                >
                                    <option value="">{t('treatmentForm.selectDentist')}</option>
                                    {dentists.map((dentist) => (
                                        <option key={dentist.id} value={dentist.id}>{personName(dentist)}</option>
                                    ))}
                                </select>
                                {fieldError('performedBy')}
                            </div>
                        )}
                    </div>

                    <fieldset>
                        <legend className={LABEL}>{t('treatmentForm.teeth')}</legend>
                        <div className="rounded-lg border border-brand-light p-4">
                            <Controller
                                name="toothNumbers"
                                control={control}
                                render={({ field }) => (
                                    <div className="flex flex-wrap gap-2">
                                        {TOOTH_NUMBERS.map((number) => {
                                            const selected = (field.value || []).includes(number);
                                            return (
                                                <button
                                                    key={number}
                                                    type="button"
                                                    aria-pressed={selected}
                                                    aria-label={t('treatmentForm.toothLabel', { number })}
                                                    onClick={() => field.onChange(selected
                                                        ? field.value.filter((value) => value !== number)
                                                        : [...(field.value || []), number].sort((a, b) => a - b))}
                                                    className={`flex h-11 w-11 items-center justify-center rounded-full text-sm font-medium transition-colors disabled:cursor-not-allowed ${selected
                                                        ? 'bg-brand text-white'
                                                        : 'border border-brand-light bg-white text-body hover:border-brand'}`}
                                                >
                                                    {number}
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            />
                            <p className="mt-2 text-sm text-body">{t('treatmentForm.teethHint')}</p>
                        </div>
                    </fieldset>

                    <fieldset aria-describedby={describedBy('procedureCodes')}>
                        <legend className={LABEL}>{t('treatmentForm.procedures')}<span aria-hidden="true"> *</span></legend>
                        <Controller
                            name="procedureCodes"
                            control={control}
                            render={({ field }) => (
                                <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-brand-light p-2">
                                    {PROCEDURE_CODES.map((procedure) => (
                                        <label key={procedure.code} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded px-2 hover:bg-brand-light/40">
                                            <input
                                                type="checkbox"
                                                checked={(field.value || []).includes(procedure.code)}
                                                onChange={(event) => changeProcedures(field, event.target.checked
                                                    ? [...(field.value || []), procedure.code]
                                                    : field.value.filter((code) => code !== procedure.code))}
                                                className="h-4 w-4 accent-brand"
                                            />
                                            <span className="flex flex-1 justify-between gap-3 text-body">
                                                <span className="font-medium">{procedure.code} - {procedure.label}</span>
                                                <span>{formatCurrency(procedure.price, i18n.language)}</span>
                                            </span>
                                        </label>
                                    ))}
                                </div>
                            )}
                        />
                        {fieldError('procedureCodes')}
                    </fieldset>

                    <div>
                        <label htmlFor={fieldId('description')} className={LABEL}>{t('treatmentForm.description')}</label>
                        <textarea
                            id={fieldId('description')}
                            {...register('description')}
                            rows={2}
                            className={inputClass('description')}
                            placeholder={t('treatmentForm.descriptionPlaceholder')}
                            aria-describedby={describedBy('description')}
                        />
                        {fieldError('description')}
                    </div>
                    <div>
                        <label htmlFor={fieldId('clinicalNotes')} className={LABEL}>{t('treatmentForm.clinicalNotes')}</label>
                        <textarea
                            id={fieldId('clinicalNotes')}
                            {...register('clinicalNotes')}
                            rows={4}
                            className={inputClass('clinicalNotes')}
                            placeholder={t('treatmentForm.clinicalNotesPlaceholder')}
                            aria-describedby={describedBy('clinicalNotes')}
                        />
                        {fieldError('clinicalNotes')}
                    </div>

                    <div>
                        <label htmlFor={fieldId('estimatedCost')} className={LABEL}>{t('treatmentForm.estimatedCost')}</label>
                        <div className="relative">
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-body" aria-hidden="true">฿</span>
                            <input
                                id={fieldId('estimatedCost')}
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                disabled={isInvoiced}
                                {...register('estimatedCost', { valueAsNumber: true })}
                                className={`${inputClass('estimatedCost')} pl-8`}
                                aria-describedby={[describedBy('estimatedCost'), isInvoiced ? fieldId('invoiced') : null].filter(Boolean).join(' ') || undefined}
                            />
                        </div>
                        {fieldError('estimatedCost')}
                        {isInvoiced && !isViewMode && (
                            <p id={fieldId('invoiced')} className="mt-1 text-sm text-body">{t('treatmentForm.invoicedCostLocked')}</p>
                        )}
                    </div>
                </fieldset>
            </form>
        </Modal>
    );
};

/**
 * Create, edit or view a treatment record.
 * `requireDentist` (true for non-dentist users) adds a required "performed by" dentist selector.
 * `onSubmit(payload)` must return a promise; a rejection is shown inside the modal.
 */
const TreatmentFormModal = ({ isOpen, onClose, onSubmit, initialData = null, patient, isViewMode = false, requireDentist = false }) => (
    isOpen ? (
        <TreatmentFormDialog
            onClose={onClose}
            onSubmit={onSubmit}
            initialData={initialData}
            patient={patient}
            isViewMode={isViewMode}
            requireDentist={requireDentist}
        />
    ) : null
);

export default TreatmentFormModal;
