import React, { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import {
    ClipboardList, Plus, Search, Edit, ToggleLeft, ToggleRight, Loader2, CheckCircle, XCircle, Save, ArrowUp, ArrowDown
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import ErrorNotice from './ui/ErrorNotice';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, FIELD_ERROR, ICON_BUTTON, INPUT, INPUT_INVALID, LABEL } from './ui/styles';
import { createProcedure, updateProcedure, toggleProcedureStatus, reorderProcedures } from '../services/api';
import useProcedures, { refreshProcedures } from '../utils/useProcedures';
import { formatTHB, roundMoney } from '../utils/money';

const FORM_ID = 'procedure-form';
const MAX_PRICE = 99999999.99; // DECIMAL(10, 2)
const CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/;
const REQUIRED_FIELDS = ['code', 'label', 'price'];

// Server error codes the manager can act on, shown in the UI language instead of the API's English text.
const ERROR_CODE_KEYS = {
    PROCEDURE_CODE_TAKEN: 'serviceManagement.procedures.error.codeTaken',
    PROCEDURE_CODE_IN_USE: 'serviceManagement.procedures.error.codeInUse'
};

const toError = (error, fallback, t) => (ERROR_CODE_KEYS[error.code]
    ? { message: t(ERROR_CODE_KEYS[error.code]) }
    : { message: error.message || fallback, details: error.details });

const buildSchema = (t) => {
    const tooLong = t('serviceManagement.procedures.validation.tooLong', { max: 150 });
    return yup.object({
        code: yup.string().trim()
            .required(t('serviceManagement.procedures.validation.codeRequired'))
            .matches(CODE_PATTERN, t('serviceManagement.procedures.validation.codeFormat')),
        label: yup.string().trim().required(t('serviceManagement.procedures.validation.labelRequired')).max(150, tooLong),
        labelTh: yup.string().trim().max(150, tooLong),
        patientLabel: yup.string().trim().max(150, tooLong),
        patientLabelTh: yup.string().trim().max(150, tooLong),
        price: yup.number()
            .transform((value, original) => (original === '' || original === null ? undefined : value))
            .typeError(t('serviceManagement.procedures.validation.priceInvalid'))
            .required(t('serviceManagement.procedures.validation.priceRequired'))
            .min(0, t('serviceManagement.procedures.validation.priceInvalid'))
            .max(MAX_PRICE, t('serviceManagement.procedures.validation.priceInvalid'))
            .test('cents', t('serviceManagement.procedures.validation.priceCents'), (value) => value === undefined || roundMoney(value) === value),
        active: yup.boolean()
    });
};

const toFormValues = (procedure) => ({
    code: procedure?.code || '',
    label: procedure?.label || '',
    labelTh: procedure?.labelTh || '',
    patientLabel: procedure?.patientLabel || '',
    patientLabelTh: procedure?.patientLabelTh || '',
    price: procedure?.price ?? '',
    active: procedure ? procedure.active !== false : true
});

const ProcedureFormModal = ({ isOpen, onClose, onSubmit, initialData, isLoading, error }) => {
    const { t } = useTranslation();
    const isEditMode = Boolean(initialData?.id);
    const schema = useMemo(() => buildSchema(t), [t]);

    const { register, handleSubmit, reset, formState: { errors } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: toFormValues(null)
    });

    useEffect(() => {
        if (isOpen) reset(toFormValues(initialData));
    }, [isOpen, initialData, reset]);

    const submit = ({ code, price, labelTh, patientLabel, patientLabelTh, ...rest }) => onSubmit({
        ...rest,
        code: code.toUpperCase(),
        price: roundMoney(price),
        // An emptied optional name is sent as null so the screens fall back to the English name.
        labelTh: labelTh || null,
        patientLabel: patientLabel || null,
        patientLabelTh: patientLabelTh || null
    });

    const fieldProps = (name, extraDescribedBy) => ({
        id: `procedure-${name}`,
        'aria-required': REQUIRED_FIELDS.includes(name) ? 'true' : undefined,
        'aria-invalid': Boolean(errors[name]),
        'aria-describedby': [errors[name] ? `procedure-${name}-error` : null, extraDescribedBy].filter(Boolean).join(' ') || undefined,
        ...register(name)
    });

    const renderError = (name) => errors[name] && (
        <p id={`procedure-${name}-error`} className={FIELD_ERROR}>{errors[name].message}</p>
    );

    const inputClass = (name) => `${INPUT} ${errors[name] ? INPUT_INVALID : ''}`;
    const star = <span aria-hidden="true"> *</span>;
    const prefix = 'serviceManagement.procedures';

    return (
        <Modal
            open={isOpen}
            onClose={onClose}
            size="lg"
            title={isEditMode ? t(`${prefix}.modal.editTitle`) : t(`${prefix}.modal.createTitle`)}
            error={error}
            footer={(
                <>
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY}>{t(`${prefix}.modal.cancel`)}</button>
                    <button type="submit" form={FORM_ID} disabled={isLoading} className={BUTTON_PRIMARY}>
                        {isLoading ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                        {isEditMode ? t(`${prefix}.modal.save`) : t(`${prefix}.modal.create`)}
                    </button>
                </>
            )}
        >
            <form id={FORM_ID} onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
                <p className="text-sm text-body">{t('common.requiredNote')}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="procedure-code" className={LABEL}>{t(`${prefix}.form.code`)}{star}</label>
                        <input type="text" autoCapitalize="characters" {...fieldProps('code', 'procedure-code-hint')} className={`${inputClass('code')} uppercase`} placeholder={t(`${prefix}.form.codePlaceholder`)} />
                        <p id="procedure-code-hint" className="mt-1 text-sm text-body">{t(`${prefix}.form.codeHint`)}</p>
                        {renderError('code')}
                    </div>
                    <div>
                        <label htmlFor="procedure-price" className={LABEL}>{t(`${prefix}.form.price`)}{star}</label>
                        <input type="number" inputMode="decimal" min="0" step="0.01" {...fieldProps('price')} className={`${inputClass('price')} tabular-nums`} placeholder="0.00" />
                        {renderError('price')}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="procedure-label" className={LABEL}>{t(`${prefix}.form.label`)}{star}</label>
                        <input type="text" {...fieldProps('label')} className={inputClass('label')} placeholder={t(`${prefix}.form.labelPlaceholder`)} />
                        {renderError('label')}
                    </div>
                    <div>
                        <label htmlFor="procedure-labelTh" className={LABEL}>{t(`${prefix}.form.labelTh`)}</label>
                        <input type="text" lang="th" {...fieldProps('labelTh')} className={inputClass('labelTh')} placeholder={t(`${prefix}.form.labelThPlaceholder`)} />
                        {renderError('labelTh')}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="procedure-patientLabel" className={LABEL}>{t(`${prefix}.form.patientLabel`)}</label>
                        <input type="text" {...fieldProps('patientLabel')} className={inputClass('patientLabel')} placeholder={t(`${prefix}.form.patientLabelPlaceholder`)} />
                        {renderError('patientLabel')}
                    </div>
                    <div>
                        <label htmlFor="procedure-patientLabelTh" className={LABEL}>{t(`${prefix}.form.patientLabelTh`)}</label>
                        <input type="text" lang="th" {...fieldProps('patientLabelTh')} className={inputClass('patientLabelTh')} placeholder={t(`${prefix}.form.patientLabelThPlaceholder`)} />
                        {renderError('patientLabelTh')}
                    </div>
                </div>

                <label className="flex items-center gap-3 cursor-pointer min-h-[44px]">
                    <input type="checkbox" {...register('active')} className="h-5 w-5 rounded border-brand-light text-brand focus:ring-brand" />
                    <span className="text-sm font-medium text-body">{t(`${prefix}.form.active`)}</span>
                </label>
            </form>
        </Modal>
    );
};

/**
 * Service Management > Procedures: the clinic's procedure list (code, names, price) that treatment
 * records, invoices, charting and the patient portal read. Managers and admins edit; other roles
 * only see it (they cannot reach the write endpoints either).
 */
const ProceduresPanel = ({ canEdit }) => {
    const { t, i18n } = useTranslation();
    const prefix = 'serviceManagement.procedures';
    const { procedures, loading, error: loadError, reload } = useProcedures();

    const [search, setSearch] = useState('');
    const [notice, setNotice] = useState(null); // { type: 'success' | 'error', text }
    const [formModal, setFormModal] = useState({ open: false, procedure: null });
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);
    const [busyId, setBusyId] = useState(null); // a toggle or move in flight: one request at a time

    // Show the latest list on opening, whatever the shared cache holds.
    useEffect(() => {
        refreshProcedures();
    }, []);

    useEffect(() => {
        if (!notice) return undefined;
        const timer = setTimeout(() => setNotice(null), 5000);
        return () => clearTimeout(timer);
    }, [notice]);

    const isThai = i18n.language === 'th';
    const name = (procedure) => (isThai && procedure.labelTh) || procedure.label;
    const patientName = (procedure) => (isThai ? (procedure.patientLabelTh || procedure.patientLabel) : procedure.patientLabel) || '-';

    const query = search.trim().toLowerCase();
    const visible = useMemo(() => (query
        ? procedures.filter((procedure) => [procedure.code, procedure.label, procedure.labelTh, procedure.patientLabel, procedure.patientLabelTh]
            .some((value) => String(value || '').toLowerCase().includes(query)))
        : procedures), [procedures, query]);
    // Moving a row only makes sense in the full list.
    const canReorder = canEdit && !query;

    const openForm = (procedure = null) => {
        setSaveError(null);
        setFormModal({ open: true, procedure });
    };
    const closeForm = () => setFormModal({ open: false, procedure: null });

    const handleFormSubmit = async (data) => {
        setIsSaving(true);
        setSaveError(null);
        try {
            if (formModal.procedure?.id) {
                await updateProcedure(formModal.procedure.id, data);
                setNotice({ type: 'success', text: t(`${prefix}.success.updated`) });
            } else {
                await createProcedure(data);
                setNotice({ type: 'success', text: t(`${prefix}.success.created`) });
            }
            closeForm();
            reload();
        } catch (error) {
            setSaveError(toError(error, t(`${prefix}.error.saveFailed`), t));
        } finally {
            setIsSaving(false);
        }
    };

    const handleToggle = async (procedure) => {
        if (busyId) return;
        setBusyId(procedure.id);
        try {
            await toggleProcedureStatus(procedure.id);
            setNotice({ type: 'success', text: procedure.active ? t(`${prefix}.success.deactivated`) : t(`${prefix}.success.activated`) });
            await reload();
        } catch (error) {
            setNotice({ type: 'error', text: error.message || t(`${prefix}.error.toggleFailed`) });
        } finally {
            setBusyId(null);
        }
    };

    const handleMove = async (procedure, direction) => {
        if (busyId) return;
        const index = procedures.findIndex((item) => item.id === procedure.id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= procedures.length) return;
        const ids = procedures.map((item) => item.id);
        [ids[index], ids[target]] = [ids[target], ids[index]];
        setBusyId(procedure.id);
        try {
            await reorderProcedures(ids);
            setNotice({ type: 'success', text: t(`${prefix}.success.reordered`) });
            await reload();
        } catch (error) {
            setNotice({ type: 'error', text: error.message || t(`${prefix}.error.reorderFailed`) });
        } finally {
            setBusyId(null);
        }
    };

    const renderStatus = (procedure) => (
        <span className={`flex items-center gap-1.5 text-sm font-medium ${procedure.active ? 'text-status-success' : 'text-status-danger'}`}>
            {procedure.active ? <CheckCircle size={16} aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
            {procedure.active ? t(`${prefix}.status.active`) : t(`${prefix}.status.inactive`)}
        </span>
    );

    const renderActions = (procedure) => {
        const label = `${procedure.code} ${name(procedure)}`;
        const toggleLabel = procedure.active ? t(`${prefix}.actions.deactivate`) : t(`${prefix}.actions.activate`);
        const index = procedures.findIndex((item) => item.id === procedure.id);
        return (
            <div className="flex items-center justify-end gap-1">
                {canReorder && (
                    <>
                        <button type="button" onClick={() => handleMove(procedure, -1)} disabled={Boolean(busyId) || index <= 0} className={ICON_BUTTON} aria-label={`${t(`${prefix}.actions.moveUp`)}: ${label}`} title={t(`${prefix}.actions.moveUp`)}>
                            <ArrowUp size={18} aria-hidden="true" />
                        </button>
                        <button type="button" onClick={() => handleMove(procedure, 1)} disabled={Boolean(busyId) || index === procedures.length - 1} className={ICON_BUTTON} aria-label={`${t(`${prefix}.actions.moveDown`)}: ${label}`} title={t(`${prefix}.actions.moveDown`)}>
                            <ArrowDown size={18} aria-hidden="true" />
                        </button>
                    </>
                )}
                {canEdit && (
                    <>
                        <button type="button" onClick={() => openForm(procedure)} className={ICON_BUTTON} aria-label={`${t(`${prefix}.actions.edit`)}: ${label}`} title={t(`${prefix}.actions.edit`)}>
                            <Edit size={18} aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            onClick={() => handleToggle(procedure)}
                            disabled={Boolean(busyId)}
                            aria-busy={busyId === procedure.id}
                            className={ICON_BUTTON}
                            aria-label={`${toggleLabel}: ${label}`}
                            title={toggleLabel}
                        >
                            {busyId === procedure.id
                                ? <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                                : procedure.active ? <ToggleRight size={18} aria-hidden="true" /> : <ToggleLeft size={18} aria-hidden="true" />}
                        </button>
                    </>
                )}
            </div>
        );
    };

    return (
        <section aria-labelledby="procedures-heading">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                <div>
                    <h2 id="procedures-heading" className="text-lg font-semibold leading-[1.4] text-brand-dark flex items-center gap-2">
                        <ClipboardList className="text-brand" aria-hidden="true" />
                        {t(`${prefix}.title`)}
                    </h2>
                    <p className="text-body mt-1">{t(`${prefix}.subtitle`)}</p>
                </div>
                {canEdit && (
                    <button type="button" onClick={() => openForm()} className={BUTTON_PRIMARY}>
                        <Plus size={20} aria-hidden="true" />
                        {t(`${prefix}.add`)}
                    </button>
                )}
            </div>

            {/* Always mounted so screen readers hear each new success message; only its text changes. */}
            <div
                role="status"
                aria-live="polite"
                className={notice?.type === 'success' ? 'mb-6 p-4 rounded-lg border bg-white flex items-center gap-3 border-status-success text-status-success' : 'sr-only'}
            >
                {notice?.type === 'success' && (
                    <>
                        <CheckCircle size={20} aria-hidden="true" />
                        {notice.text}
                    </>
                )}
            </div>
            {notice?.type === 'error' && (
                <div role="alert" className="mb-6 p-4 rounded-lg border bg-white flex items-center gap-3 border-status-danger text-status-danger">
                    <XCircle size={20} aria-hidden="true" />
                    {notice.text}
                </div>
            )}

            {canEdit && <p className="mb-4 text-sm text-body">{t(`${prefix}.priceNote`)}</p>}

            <div className={`${CARD} p-4 mb-6`}>
                <label htmlFor="procedure-search" className={LABEL}>{t(`${prefix}.search`)}</label>
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand h-5 w-5" aria-hidden="true" />
                    <input
                        id="procedure-search"
                        type="search"
                        placeholder={t(`${prefix}.searchPlaceholder`)}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className={`${INPUT} pl-10`}
                    />
                </div>
            </div>

            {loading ? (
                <div className="flex justify-center py-20" role="status" aria-label={t(`${prefix}.loading`)}>
                    <Loader2 className="h-10 w-10 text-brand animate-spin" aria-hidden="true" />
                </div>
            ) : loadError && procedures.length === 0 ? (
                <ErrorNotice error={loadError} title={t(`${prefix}.error.loadFailed`)} onRetry={reload} />
            ) : visible.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-brand-light p-12 text-center">
                    <ClipboardList className="h-12 w-12 text-brand mx-auto mb-4" aria-hidden="true" />
                    <h3 className="text-lg font-medium text-brand-dark">{t(`${prefix}.noProcedures`)}</h3>
                    <p className="text-body mt-1">{t(`${prefix}.noProceduresDesc`)}</p>
                </div>
            ) : (
                <>
                    <div className={`hidden lg:block ${CARD} overflow-x-auto`}>
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-brand-light text-brand-dark text-sm">
                                    <th scope="col" className="px-6 py-4 font-medium">{t(`${prefix}.table.code`)}</th>
                                    <th scope="col" className="px-6 py-4 font-medium">{t(`${prefix}.table.name`)}</th>
                                    <th scope="col" className="px-6 py-4 font-medium">{t(`${prefix}.table.patientName`)}</th>
                                    <th scope="col" className="px-6 py-4 font-medium">{t(`${prefix}.table.price`)}</th>
                                    <th scope="col" className="px-6 py-4 font-medium">{t(`${prefix}.table.status`)}</th>
                                    {canEdit && <th scope="col" className="px-6 py-4 font-medium text-right">{t(`${prefix}.table.actions`)}</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-light">
                                {visible.map((procedure) => (
                                    <tr key={procedure.id} className="hover:bg-brand-light/30 transition-colors">
                                        <td className="px-6 py-4 font-medium text-brand-dark tabular-nums">{procedure.code}</td>
                                        <td className="px-6 py-4 text-body">{name(procedure)}</td>
                                        <td className="px-6 py-4 text-body">{patientName(procedure)}</td>
                                        <td className="px-6 py-4 text-body tabular-nums">{formatTHB(procedure.price)}</td>
                                        <td className="px-6 py-4">{renderStatus(procedure)}</td>
                                        {canEdit && <td className="px-6 py-4">{renderActions(procedure)}</td>}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <ul className="lg:hidden space-y-4">
                        {visible.map((procedure) => (
                            <li key={procedure.id} className={`${CARD} p-5`}>
                                <div className="flex justify-between items-start gap-3 mb-3">
                                    <div className="min-w-0">
                                        <h3 className="font-medium text-brand-dark break-words">{procedure.code} · {name(procedure)}</h3>
                                        <p className="text-sm text-body break-words">{patientName(procedure)}</p>
                                    </div>
                                    <p className="font-medium text-brand-dark tabular-nums whitespace-nowrap">{formatTHB(procedure.price)}</p>
                                </div>
                                <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-brand-light">
                                    {renderStatus(procedure)}
                                    {renderActions(procedure)}
                                </div>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            {canEdit && (
                <ProcedureFormModal
                    isOpen={formModal.open}
                    onClose={closeForm}
                    onSubmit={handleFormSubmit}
                    initialData={formModal.procedure}
                    isLoading={isSaving}
                    error={saveError}
                />
            )}
        </section>
    );
};

export default ProceduresPanel;
