import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import {
    ArrowDown, ArrowUp, Edit, Eye, EyeOff, Loader2, MessageSquareQuote, Plus, Save, Star, Tag, Trash2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import ErrorNotice from './ui/ErrorNotice';
import LiveNotice from './LiveNotice';
import { RequiredMark } from './forms/RequiredMark';
import {
    BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, FIELD_ERROR, ICON_BUTTON, INPUT, INPUT_INVALID, LABEL
} from './ui/styles';
import { siteContentApi } from '../services/api';
import useNotice from '../utils/useNotice';
import { resetSiteContentCache } from '../utils/useSiteContent';
import { roundMoney } from '../utils/money';
import { DEFAULT_PROMOTION_ICON, PROMOTION_ICONS, formatPromotionAmount } from './promotionDisplay';

const PREFIX = 'websiteContent';
const MAX_PRICE = 99999999.99; // DECIMAL(10, 2)
const MAX_ITEM_LINES = 8;
const RATINGS = [5, 4, 3, 2, 1];

/**
 * Field types: text | textarea | lines (textarea, one item per line) | price | rating | icon | checkbox.
 * `rows` lays the form out; a row of two is a Thai / English pair. Limits match the server's.
 */
const KINDS = {
    promotions: {
        Icon: Tag,
        rows: [
            [{ name: 'titleTh', type: 'text', max: 120, required: true, lang: 'th' }, { name: 'titleEn', type: 'text', max: 120, lang: 'en' }],
            [{ name: 'badgeTh', type: 'text', max: 60, lang: 'th' }, { name: 'badgeEn', type: 'text', max: 60, lang: 'en' }],
            [{ name: 'itemsTh', type: 'lines', max: 600, lang: 'th', hint: 'items' }, { name: 'itemsEn', type: 'lines', max: 600, lang: 'en', hint: 'items' }],
            [{ name: 'priceLabelTh', type: 'text', max: 60, lang: 'th' }, { name: 'priceLabelEn', type: 'text', max: 60, lang: 'en' }],
            [{ name: 'priceAmount', type: 'price', hint: 'priceAmount' }, { name: 'icon', type: 'icon' }],
            [{ name: 'highlightTh', type: 'text', max: 80, lang: 'th', hint: 'highlight' }, { name: 'highlightEn', type: 'text', max: 80, lang: 'en' }],
            [{ name: 'finePrintTh', type: 'text', max: 200, lang: 'th', hint: 'finePrint' }, { name: 'finePrintEn', type: 'text', max: 200, lang: 'en' }],
            [{ name: 'featured', type: 'checkbox' }],
            [{ name: 'published', type: 'checkbox' }],
        ],
        nameOf: (item) => item.titleTh,
    },
    testimonials: {
        Icon: MessageSquareQuote,
        rows: [
            [{ name: 'authorNameTh', type: 'text', max: 80, required: true, lang: 'th' }, { name: 'authorNameEn', type: 'text', max: 80, lang: 'en' }],
            [{ name: 'serviceTh', type: 'text', max: 100, lang: 'th' }, { name: 'serviceEn', type: 'text', max: 100, lang: 'en' }],
            [{ name: 'quoteTh', type: 'textarea', max: 600, required: true, lang: 'th' }, { name: 'quoteEn', type: 'textarea', max: 600, lang: 'en' }],
            [{ name: 'rating', type: 'rating', hint: 'rating' }],
            [{ name: 'published', type: 'checkbox' }],
        ],
        nameOf: (item) => item.authorNameTh,
    },
};

const emptyToNull = (value, original) => (original === '' || original === null || original === undefined ? null : value);
const lineCount = (value) => String(value || '').split('\n').filter((line) => line.trim()).length;

const ruleFor = (field, t) => {
    const tooLong = t(`${PREFIX}.validation.tooLong`, { max: field.max });
    const required = t(`${PREFIX}.validation.required`);
    switch (field.type) {
        case 'checkbox':
            return yup.boolean();
        case 'icon':
            return yup.string().oneOf(Object.keys(PROMOTION_ICONS));
        case 'rating':
            return yup.number().transform(emptyToNull).nullable().integer().min(1).max(5);
        case 'price':
            return yup.number()
                .transform(emptyToNull)
                .nullable()
                .typeError(t(`${PREFIX}.validation.priceInvalid`))
                .min(0, t(`${PREFIX}.validation.priceInvalid`))
                .max(MAX_PRICE, t(`${PREFIX}.validation.priceInvalid`))
                .test('cents', t(`${PREFIX}.validation.priceCents`), (value) => value === null || value === undefined || roundMoney(value) === value);
        case 'lines':
            return yup.string().trim().max(field.max, tooLong)
                .test('lines', t(`${PREFIX}.validation.tooManyLines`, { max: MAX_ITEM_LINES }), (value) => lineCount(value) <= MAX_ITEM_LINES);
        default: {
            const rule = yup.string().trim().max(field.max, tooLong);
            return field.required ? rule.required(required) : rule;
        }
    }
};

const defaultFor = (field, item) => {
    const value = item?.[field.name];
    if (field.type === 'checkbox') return Boolean(value);
    if (field.type === 'icon') return PROMOTION_ICONS[value] ? value : DEFAULT_PROMOTION_ICON;
    return value === null || value === undefined ? '' : String(value);
};

/** What the server gets: optional text left empty is sent as null (the site then falls back or hides the line). */
const toPayload = (fields, values) => Object.fromEntries(fields.map((field) => {
    const value = values[field.name];
    if (field.type === 'checkbox') return [field.name, Boolean(value)];
    if (field.type === 'price') return [field.name, value === null || value === undefined ? null : roundMoney(value)];
    if (field.type === 'rating') return [field.name, value ?? null];
    if (field.type === 'icon' || field.required) return [field.name, value];
    return [field.name, value || null];
}));

const ContentFormModal = ({ kind, isOpen, onClose, onSubmit, initialData, isLoading, error }) => {
    const { t } = useTranslation();
    const { rows } = KINDS[kind];
    const fields = useMemo(() => rows.flat(), [rows]);
    const schema = useMemo(() => yup.object(Object.fromEntries(fields.map((field) => [field.name, ruleFor(field, t)]))), [fields, t]);
    const toFormValues = useCallback(
        (item) => Object.fromEntries(fields.map((field) => [field.name, defaultFor(field, item)])),
        [fields],
    );
    const isEditMode = Boolean(initialData?.id);
    const formId = `site-content-${kind}-form`;
    const label = (name) => t(`${PREFIX}.${kind}.form.${name}`);

    const { register, handleSubmit, reset, formState: { errors } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: toFormValues(null),
    });

    useEffect(() => {
        if (isOpen) reset(toFormValues(initialData));
    }, [isOpen, initialData, reset, toFormValues]);

    const renderField = (field) => {
        const id = `${kind}-${field.name}`;
        const hintId = field.hint ? `${id}-hint` : null;
        const invalid = Boolean(errors[field.name]);
        const common = {
            id,
            'aria-required': field.required ? 'true' : undefined,
            'aria-invalid': invalid,
            'aria-describedby': [invalid ? `${id}-error` : null, hintId].filter(Boolean).join(' ') || undefined,
            ...register(field.name),
        };
        const inputClass = `${INPUT} ${invalid ? INPUT_INVALID : ''}`;

        if (field.type === 'checkbox') {
            return (
                <label key={field.name} className="flex items-start gap-3 cursor-pointer min-h-[44px] py-2">
                    <input type="checkbox" {...register(field.name)} className="mt-0.5 h-5 w-5 rounded border-brand text-brand focus:ring-brand" />
                    <span className="text-sm font-medium text-body">{label(field.name)}</span>
                </label>
            );
        }

        let control;
        if (field.type === 'textarea' || field.type === 'lines') {
            control = <textarea rows={field.type === 'lines' ? 3 : 4} lang={field.lang} maxLength={field.max} {...common} className={inputClass} />;
        } else if (field.type === 'price') {
            control = <input type="number" inputMode="decimal" min="0" step="0.01" {...common} className={`${inputClass} tabular-nums`} placeholder="0.00" />;
        } else if (field.type === 'rating') {
            control = (
                <select {...common} className={inputClass}>
                    <option value="">{t(`${PREFIX}.noRating`)}</option>
                    {RATINGS.map((rating) => <option key={rating} value={rating}>{t(`${PREFIX}.ratingValue`, { rating })}</option>)}
                </select>
            );
        } else if (field.type === 'icon') {
            control = (
                <select {...common} className={inputClass}>
                    {Object.keys(PROMOTION_ICONS).map((icon) => <option key={icon} value={icon}>{t(`${PREFIX}.icons.${icon}`)}</option>)}
                </select>
            );
        } else {
            control = <input type="text" lang={field.lang} maxLength={field.max} {...common} className={inputClass} />;
        }

        return (
            <div key={field.name}>
                <label htmlFor={id} className={LABEL}>{label(field.name)}{field.required && <RequiredMark />}</label>
                {control}
                {field.hint && <p id={hintId} className="mt-1 text-sm text-body">{t(`${PREFIX}.${kind}.hint.${field.hint}`)}</p>}
                {invalid && <p id={`${id}-error`} className={FIELD_ERROR}>{errors[field.name].message}</p>}
            </div>
        );
    };

    return (
        <Modal
            open={isOpen}
            onClose={onClose}
            size="lg"
            title={t(`${PREFIX}.${kind}.${isEditMode ? 'editTitle' : 'createTitle'}`)}
            error={error}
            footer={(
                <>
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY}>{t(`${PREFIX}.modal.cancel`)}</button>
                    <button type="submit" form={formId} disabled={isLoading} className={BUTTON_PRIMARY}>
                        {isLoading ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                        {t(`${PREFIX}.modal.${isEditMode ? 'save' : 'create'}`)}
                    </button>
                </>
            )}
        >
            <form id={formId} onSubmit={handleSubmit((values) => onSubmit(toPayload(fields, values)))} className="space-y-4" noValidate>
                <p className="text-sm text-body">{t('common.requiredNote')} {t(`${PREFIX}.englishNote`)}</p>
                {rows.map((row) => (row.length > 1
                    ? <div key={row[0].name} className="grid grid-cols-1 md:grid-cols-2 gap-4">{row.map(renderField)}</div>
                    : renderField(row[0])))}
            </form>
        </Modal>
    );
};

const PromotionSummary = ({ item }) => {
    const { t } = useTranslation();
    const price = [item.priceLabelTh, formatPromotionAmount(item.priceAmount), item.highlightTh].filter(Boolean).join(' ');
    const lines = [item.badgeTh, price, item.finePrintTh].filter(Boolean);
    return (
        <>
            <h3 className="font-medium text-brand-dark break-words">
                {item.titleTh}
                {item.featured && (
                    <span className="ml-2 inline-block rounded-full border border-brand px-2 py-0.5 text-xs font-medium text-brand align-middle">
                        {t(`${PREFIX}.featuredTag`)}
                    </span>
                )}
            </h3>
            {item.titleEn && <p lang="en" className="text-sm text-body break-words">{item.titleEn}</p>}
            {lines.length > 0 && <p className="mt-1 text-sm text-body break-words">{lines.join(' · ')}</p>}
        </>
    );
};

const TestimonialSummary = ({ item }) => {
    const { t } = useTranslation();
    return (
        <>
            <h3 className="font-medium text-brand-dark break-words">{item.authorNameTh}</h3>
            <p className="text-sm text-brand flex flex-wrap items-center gap-x-2">
                {item.serviceTh && <span className="break-words">{item.serviceTh}</span>}
                <span className="inline-flex items-center gap-1">
                    {item.rating ? <Star size={14} className="fill-current" aria-hidden="true" /> : null}
                    {item.rating ? t(`${PREFIX}.ratingValue`, { rating: item.rating }) : t(`${PREFIX}.noRating`)}
                </span>
            </p>
            <p className="mt-1 text-sm text-body break-words line-clamp-3">&ldquo;{item.quoteTh}&rdquo;</p>
        </>
    );
};

const SUMMARY = { promotions: PromotionSummary, testimonials: TestimonialSummary };

/**
 * Website content > one kind of entry ('promotions' | 'testimonials'): list, add, edit, publish or
 * unpublish, reorder and delete. The page is limited to managers and admins, as are the endpoints.
 * Entries are shown as cards at every width, in the order the website uses.
 */
const SiteContentPanel = ({ kind }) => {
    const { t } = useTranslation();
    const { Icon, nameOf } = KINDS[kind];
    const Summary = SUMMARY[kind];
    const api = useMemo(() => siteContentApi(kind), [kind]);
    const prefix = `${PREFIX}.${kind}`;
    const headingId = `site-content-${kind}-heading`;

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const { notice, show: showNotice, clear: clearNotice } = useNotice();
    const [actionError, setActionError] = useState(null);
    const [formModal, setFormModal] = useState({ open: false, item: null });
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);
    const [busyId, setBusyId] = useState(null); // a publish toggle or move in flight: one request at a time
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteError, setDeleteError] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const load = useCallback(async ({ quiet = false } = {}) => {
        if (!quiet) setLoading(true);
        setLoadError(null);
        try {
            const response = await api.list();
            setItems(Array.isArray(response) ? response : []);
        } catch (error) {
            if (!quiet) setItems([]);
            setLoadError(error.message || t(`${PREFIX}.error.loadFailed`));
        } finally {
            setLoading(false);
        }
    }, [api, t]);

    useEffect(() => {
        load();
    }, [load]);

    // The public page caches its content for a minute; drop this browser's copy so a manager who
    // opens the home page next sees the change.
    const afterChange = (message) => {
        resetSiteContentCache();
        setActionError(null);
        showNotice(message);
        return load({ quiet: true });
    };

    const openForm = (item = null) => {
        setSaveError(null);
        setFormModal({ open: true, item });
    };
    const closeForm = () => setFormModal({ open: false, item: null });

    const handleFormSubmit = async (data) => {
        setIsSaving(true);
        setSaveError(null);
        try {
            const editing = formModal.item?.id;
            if (editing) await api.update(editing, data);
            else await api.create(data);
            closeForm();
            afterChange(t(`${prefix}.success.${editing ? 'updated' : 'created'}`));
        } catch (error) {
            setSaveError({ message: error.message || t(`${PREFIX}.error.saveFailed`), details: error.details });
        } finally {
            setIsSaving(false);
        }
    };

    const runRowAction = async (item, request, successKey, errorKey) => {
        if (busyId) return;
        setBusyId(item.id);
        try {
            await request();
            await afterChange(t(`${prefix}.success.${successKey}`));
        } catch (error) {
            clearNotice();
            setActionError(error.message || t(`${PREFIX}.error.${errorKey}`));
        } finally {
            setBusyId(null);
        }
    };

    const handleToggle = (item) => runRowAction(
        item, () => api.togglePublished(item.id), item.published ? 'unpublished' : 'published', 'toggleFailed',
    );

    const handleMove = (item, direction) => {
        const index = items.findIndex((entry) => entry.id === item.id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= items.length) return undefined;
        const ids = items.map((entry) => entry.id);
        [ids[index], ids[target]] = [ids[target], ids[index]];
        return runRowAction(item, () => api.reorder(ids), 'reordered', 'reorderFailed');
    };

    const requestDelete = (item) => {
        setDeleteError(null);
        setDeleteTarget(item);
    };

    const confirmDelete = async () => {
        setIsDeleting(true);
        setDeleteError(null);
        try {
            await api.remove(deleteTarget.id);
            setDeleteTarget(null);
            afterChange(t(`${prefix}.success.deleted`));
        } catch (error) {
            setDeleteError({ message: error.message || t(`${PREFIX}.error.deleteFailed`) });
        } finally {
            setIsDeleting(false);
        }
    };

    const renderActions = (item, index) => {
        const name = nameOf(item);
        const action = (key) => t(`${PREFIX}.actions.${key}`);
        const toggleLabel = action(item.published ? 'unpublish' : 'publish');
        const busy = Boolean(busyId);
        return (
            <div className="flex flex-wrap items-center justify-end gap-1">
                <button type="button" onClick={() => handleMove(item, -1)} disabled={busy || index === 0} className={ICON_BUTTON} aria-label={`${action('moveUp')}: ${name}`} title={action('moveUp')}>
                    <ArrowUp size={18} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => handleMove(item, 1)} disabled={busy || index === items.length - 1} className={ICON_BUTTON} aria-label={`${action('moveDown')}: ${name}`} title={action('moveDown')}>
                    <ArrowDown size={18} aria-hidden="true" />
                </button>
                <button type="button" onClick={() => openForm(item)} className={ICON_BUTTON} aria-label={`${action('edit')}: ${name}`} title={action('edit')}>
                    <Edit size={18} aria-hidden="true" />
                </button>
                <button
                    type="button"
                    onClick={() => handleToggle(item)}
                    disabled={busy}
                    aria-busy={busyId === item.id}
                    aria-pressed={Boolean(item.published)}
                    className={ICON_BUTTON}
                    aria-label={`${toggleLabel}: ${name}`}
                    title={toggleLabel}
                >
                    {busyId === item.id
                        ? <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                        : item.published ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
                </button>
                <button type="button" onClick={() => requestDelete(item)} disabled={busy} className={ICON_BUTTON} aria-label={`${action('delete')}: ${name}`} title={action('delete')}>
                    <Trash2 size={18} aria-hidden="true" />
                </button>
            </div>
        );
    };

    return (
        <section aria-labelledby={headingId}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                <div>
                    <h2 id={headingId} className="text-lg font-semibold leading-[1.4] text-brand-dark flex items-center gap-2">
                        <Icon className="text-brand" aria-hidden="true" />
                        {t(`${prefix}.heading`)}
                    </h2>
                    <p className="text-body mt-1">{t(`${prefix}.description`)}</p>
                </div>
                <button type="button" onClick={() => openForm()} className={BUTTON_PRIMARY}>
                    <Plus size={20} aria-hidden="true" />
                    {t(`${prefix}.add`)}
                </button>
            </div>

            <LiveNotice notice={notice} onDismiss={clearNotice} />
            <ErrorNotice error={actionError} onDismiss={() => setActionError(null)} />

            {loading ? (
                <div className="flex justify-center py-20" role="status" aria-label={t(`${PREFIX}.loading`)}>
                    <Loader2 className="h-10 w-10 text-brand animate-spin motion-reduce:animate-none" aria-hidden="true" />
                </div>
            ) : loadError && items.length === 0 ? (
                <ErrorNotice error={loadError} title={t(`${PREFIX}.error.loadFailed`)} onRetry={() => load()} />
            ) : items.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-brand-light p-12 text-center">
                    <Icon className="h-12 w-12 text-brand mx-auto mb-4" aria-hidden="true" />
                    <h3 className="text-lg font-medium text-brand-dark">{t(`${prefix}.empty`)}</h3>
                    <p className="text-body mt-1">{t(`${prefix}.emptyDesc`)}</p>
                </div>
            ) : (
                <ul className="space-y-4">
                    {items.map((item, index) => (
                        <li key={item.id} className={`${CARD} p-5 flex flex-col gap-3 md:flex-row md:items-start md:justify-between`}>
                            <div className="min-w-0 flex-1">
                                <Summary item={item} />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-brand-light pt-3 md:flex-col md:items-end md:border-t-0 md:pt-0">
                                <span className={`flex items-center gap-1.5 text-sm font-medium ${item.published ? 'text-status-success' : 'text-body'}`}>
                                    {item.published ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
                                    {t(`${PREFIX}.status.${item.published ? 'published' : 'draft'}`)}
                                </span>
                                {renderActions(item, index)}
                            </div>
                        </li>
                    ))}
                </ul>
            )}

            <ContentFormModal
                kind={kind}
                isOpen={formModal.open}
                onClose={closeForm}
                onSubmit={handleFormSubmit}
                initialData={formModal.item}
                isLoading={isSaving}
                error={saveError}
            />

            <Modal
                open={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                size="sm"
                title={t(`${prefix}.deleteTitle`)}
                error={deleteError}
                footer={(
                    <>
                        <button type="button" data-autofocus onClick={() => setDeleteTarget(null)} className={BUTTON_SECONDARY}>{t(`${PREFIX}.modal.cancel`)}</button>
                        <button type="button" onClick={confirmDelete} disabled={isDeleting} className={BUTTON_DANGER}>
                            {isDeleting ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Trash2 size={18} aria-hidden="true" />}
                            {t(`${PREFIX}.delete.confirm`)}
                        </button>
                    </>
                )}
            >
                {deleteTarget && (
                    <>
                        <p className="font-medium text-brand-dark break-words">{nameOf(deleteTarget)}</p>
                        <p className="mt-2 text-body">{t(`${PREFIX}.delete.warning`)}</p>
                    </>
                )}
            </Modal>
        </section>
    );
};

export default SiteContentPanel;
