import React, { useEffect, useId, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import { Loader2, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import useProcedures from '../utils/useProcedures';
import { getDentists } from '../services/api';
import { todayLocal } from '../utils/date';
import { formatCurrency, personName, toDateOnly } from './clinical/format';
import { TREATMENT_STATUSES, getStatusDefinition } from './clinical/status';
import { RequiredMark, RequiredNote } from './forms/RequiredMark';
import ToothPicker from './clinical/ToothPicker';

const FORM_ID = 'treatment-form';

const roundMoney = (value) => Math.round(Number(value) * 100) / 100;

// Prices come from the clinic's procedure list (Service Management > Procedures), not from code.
const proceduresTotal = (codes, priceFor) => roundMoney(codes.reduce((sum, code) => sum + priceFor(code), 0));

const toFormValues = (treatment, defaultDentistId = '') => ({
    treatmentDate: toDateOnly(treatment?.treatmentDate) || todayLocal(),
    status: treatment?.status || 'planned',
    procedureCodes: treatment?.procedureCodes || [],
    // Stored (Universal) numbers; the picker shows them in the clinic's numbering system
    toothNumbers: (treatment?.toothNumbers || []).map(Number),
    description: treatment?.description || '',
    clinicalNotes: treatment?.clinicalNotes || '',
    estimatedCost: treatment ? Number(treatment.estimatedCost) || 0 : 0,
    performedBy: treatment?.performedBy || defaultDentistId || '',
});

// Mounted only while open, so every open starts from `initialData` with no leftover state
const TreatmentFormDialog = ({ onClose, onSubmit, initialData, patient, isViewMode, requireDentist, defaultDentistId }) => {
    const { t, i18n } = useTranslation();
    const idPrefix = useId();
    const fieldId = (name) => `${idPrefix}-${name}`;
    const [submitError, setSubmitError] = useState(null);
    const [dentists, setDentists] = useState([]);
    const {
        offered, loading: proceduresLoading, error: proceduresError, reload: reloadProcedures, find: findProcedure, labelFor, priceFor,
    } = useProcedures();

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
        defaultValues: toFormValues(initialData, defaultDentistId),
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
    // With a single dentist there is nothing to choose: preselect them.
    useEffect(() => {
        if (dentists.length === 0) return;
        const current = getValues('performedBy');
        if (current) setValue('performedBy', current);
        else if (dentists.length === 1) setValue('performedBy', dentists[0].id);
    }, [dentists, getValues, setValue]);

    // New records: the estimate follows the selected procedures until the user edits it
    const changeProcedures = (field, codes) => {
        field.onChange(codes);
        if (!initialData && !dirtyFields.estimatedCost) setValue('estimatedCost', proceduresTotal(codes, priceFor));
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

            {!isViewMode && <RequiredNote className="-mt-3 mb-5" />}
            <form id={FORM_ID} onSubmit={handleSubmit(submit)} className="space-y-6" noValidate>
                <fieldset disabled={isViewMode} className="space-y-6">
                    <div className={`grid grid-cols-1 gap-6 ${showDentistSelect ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
                        <div>
                            <label htmlFor={fieldId('treatmentDate')} className={LABEL}>{t('treatmentForm.date')}<RequiredMark /></label>
                            <input
                                id={fieldId('treatmentDate')}
                                type="date"
                                aria-required="true"
                                {...register('treatmentDate')}
                                className={inputClass('treatmentDate')}
                                aria-describedby={describedBy('treatmentDate')}
                            />
                            {fieldError('treatmentDate')}
                        </div>
                        <div>
                            <label htmlFor={fieldId('status')} className={LABEL}>{t('treatmentForm.statusLabel')}<RequiredMark /></label>
                            <select id={fieldId('status')} {...register('status')} className={inputClass('status')} aria-required="true">
                                {TREATMENT_STATUSES.map((status) => (
                                    <option key={status} value={status}>{t(getStatusDefinition('treatment', status).labelKey)}</option>
                                ))}
                            </select>
                        </div>
                        {showDentistSelect && (
                            <div>
                                <label htmlFor={fieldId('performedBy')} className={LABEL}>
                                    {t('treatmentForm.performedBy')}<RequiredMark />
                                </label>
                                <select
                                    id={fieldId('performedBy')}
                                    aria-required="true"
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
                                render={({ field }) => <ToothPicker value={field.value} onChange={field.onChange} />}
                            />
                            <p className="mt-2 text-sm text-body">{t('treatmentForm.teethHint')}</p>
                        </div>
                    </fieldset>

                    <fieldset aria-describedby={describedBy('procedureCodes')} aria-required="true">
                        <legend className={LABEL}>{t('treatmentForm.procedures')}<RequiredMark /></legend>
                        <Controller
                            name="procedureCodes"
                            control={control}
                            render={({ field }) => {
                                // New treatments offer active procedures only; a record being edited keeps the
                                // ones it already has, even if the clinic has deactivated them since.
                                const selected = field.value || [];
                                const kept = selected
                                    .filter((code) => !offered.some((procedure) => procedure.code === code))
                                    .map((code) => findProcedure(code) || { code, price: 0, active: false });
                                const options = [...offered, ...kept];
                                if (proceduresLoading) {
                                    return (
                                        <div role="status" className="flex items-center gap-2 rounded-lg border border-brand-light p-4 text-body">
                                            <Loader2 className="animate-spin text-brand" size={18} aria-hidden="true" />
                                            {t('treatmentForm.proceduresLoading')}
                                        </div>
                                    );
                                }
                                if (proceduresError && options.length === 0) {
                                    return (
                                        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-status-danger p-4 text-status-danger">
                                            {t('treatmentForm.proceduresLoadFailed')}
                                            <button type="button" onClick={reloadProcedures} className={BUTTON_SECONDARY}>{t('treatmentForm.proceduresRetry')}</button>
                                        </div>
                                    );
                                }
                                return (
                                    <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-brand-light p-2">
                                        {options.map((procedure) => (
                                            <label key={procedure.code} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-brand-light/40">
                                                <input
                                                    type="checkbox"
                                                    checked={selected.includes(procedure.code)}
                                                    onChange={(event) => changeProcedures(field, event.target.checked
                                                        ? [...selected, procedure.code]
                                                        : selected.filter((code) => code !== procedure.code))}
                                                    className="h-4 w-4 accent-brand"
                                                />
                                                <span className="flex flex-1 justify-between gap-3 text-body">
                                                    <span className="font-medium">
                                                        {procedure.code} - {labelFor(procedure.code)}
                                                        {procedure.active === false && ` (${t('treatmentForm.procedureInactive')})`}
                                                    </span>
                                                    <span>{formatCurrency(procedure.price, i18n.language)}</span>
                                                </span>
                                            </label>
                                        ))}
                                    </div>
                                );
                            }}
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
                        <label htmlFor={fieldId('estimatedCost')} className={LABEL}>{t('treatmentForm.estimatedCost')}<RequiredMark /></label>
                        <div className="relative">
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-body" aria-hidden="true">฿</span>
                            <input
                                id={fieldId('estimatedCost')}
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                aria-required="true"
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
 * `requireDentist` (true for non-dentist users) adds a required "performed by" dentist selector,
 * preset to `defaultDentistId` (e.g. the dentist of today's appointment) for a new record.
 * `onSubmit(payload)` must return a promise; a rejection is shown inside the modal.
 */
const TreatmentFormModal = ({ isOpen, onClose, onSubmit, initialData = null, patient, isViewMode = false, requireDentist = false, defaultDentistId = '' }) => (
    isOpen ? (
        <TreatmentFormDialog
            onClose={onClose}
            onSubmit={onSubmit}
            initialData={initialData}
            patient={patient}
            isViewMode={isViewMode}
            requireDentist={requireDentist}
            defaultDentistId={defaultDentistId}
        />
    ) : null
);

export default TreatmentFormModal;
