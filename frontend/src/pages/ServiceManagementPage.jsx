import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';
import {
    Stethoscope, Plus, Search, Edit, Trash2, ToggleLeft, ToggleRight, Loader2, CheckCircle, XCircle,
    Clock, Save, ClipboardList, Settings
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import Modal from '../components/ui/Modal';
import ErrorNotice from '../components/ui/ErrorNotice';
import ProceduresPanel from '../components/ProceduresPanel';
import ClinicSettingsPanel from '../components/ClinicSettingsPanel';
import {
    BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, FIELD_ERROR, ICON_BUTTON, INPUT, INPUT_INVALID, LABEL
} from '../components/ui/styles';
import {
    getServices, createService, updateService, deleteService, toggleServiceStatus
} from '../services/api';
import useSession from '../utils/useSession';
import { formatTHB, roundMoney } from '../utils/money';

// Must match the Service.category ENUM on the server.
const CATEGORIES = ['general', 'cosmetic', 'orthodontics', 'surgical', 'preventive', 'restorative', 'pediatric'];

// Only managers and admins may create, edit, enable/disable or delete services (Role policy).
const SERVICE_EDITOR_ROLES = ['manager', 'admin'];

const EMPTY_FILTERS = { search: '', category: 'all' };
const FORM_ID = 'service-form';
const MAX_PRICE = 99999999.99; // DECIMAL(10, 2)
const REQUIRED_FIELDS = ['name', 'category', 'duration', 'sortOrder'];

// Server error codes the manager can act on, shown in the UI language instead of the API's English text.
const ERROR_CODE_KEYS = {
    SERVICE_NAME_TAKEN: 'serviceManagement.error.nameTaken',
    SERVICE_IN_USE: 'serviceManagement.error.inUse'
};

const toError = (error, fallback, t) => (ERROR_CODE_KEYS[error.code]
    ? { message: t(ERROR_CODE_KEYS[error.code]) }
    : { message: error.message || fallback, details: error.details });

const optionalNumber = (value, original) => (original === '' || original === null ? null : value);

const buildServiceSchema = (t) => yup.object({
    name: yup.string().trim()
        .required(t('serviceManagement.validation.nameRequired'))
        .max(100, t('serviceManagement.validation.tooLong', { max: 100 })),
    nameTh: yup.string().trim().max(100, t('serviceManagement.validation.tooLong', { max: 100 })),
    description: yup.string().trim().max(2000, t('serviceManagement.validation.tooLong', { max: 2000 })),
    descriptionTh: yup.string().trim().max(2000, t('serviceManagement.validation.tooLong', { max: 2000 })),
    category: yup.string().oneOf(CATEGORIES, t('serviceManagement.validation.categoryRequired')).required(t('serviceManagement.validation.categoryRequired')),
    basePrice: yup.number()
        .transform(optionalNumber)
        .nullable()
        .typeError(t('serviceManagement.validation.priceInvalid'))
        .min(0, t('serviceManagement.validation.priceInvalid'))
        .max(MAX_PRICE, t('serviceManagement.validation.priceInvalid'))
        .test('cents', t('serviceManagement.validation.priceCents'), (value) => value === null || value === undefined || roundMoney(value) === value),
    duration: yup.number()
        .typeError(t('serviceManagement.validation.durationRange'))
        .required(t('serviceManagement.validation.durationRange'))
        .integer(t('serviceManagement.validation.durationRange'))
        .min(5, t('serviceManagement.validation.durationRange'))
        .max(480, t('serviceManagement.validation.durationRange')),
    sortOrder: yup.number()
        .typeError(t('serviceManagement.validation.sortOrderRange'))
        .required(t('serviceManagement.validation.sortOrderRange'))
        .integer(t('serviceManagement.validation.sortOrderRange'))
        .min(0, t('serviceManagement.validation.sortOrderRange'))
        .max(10000, t('serviceManagement.validation.sortOrderRange')),
    active: yup.boolean()
});

const toFormValues = (service) => ({
    name: service?.name || '',
    nameTh: service?.nameTh || '',
    description: service?.description || '',
    descriptionTh: service?.descriptionTh || '',
    category: service?.category || 'general',
    basePrice: service?.basePrice ?? '',
    duration: service?.duration ?? 30,
    sortOrder: service?.sortOrder ?? 0,
    active: service ? service.active !== false : true
});

const ServiceFormModal = ({ isOpen, onClose, onSubmit, initialData, isLoading, error }) => {
    const { t } = useTranslation();
    const isEditMode = Boolean(initialData?.id);
    const schema = useMemo(() => buildServiceSchema(t), [t]);

    const { register, handleSubmit, reset, formState: { errors } } = useForm({
        resolver: yupResolver(schema),
        defaultValues: toFormValues(null)
    });

    useEffect(() => {
        if (isOpen) reset(toFormValues(initialData));
    }, [isOpen, initialData, reset]);

    const submit = ({ basePrice, nameTh, description, descriptionTh, ...rest }) => onSubmit({
        ...rest,
        nameTh: nameTh || null,
        description: description || null,
        descriptionTh: descriptionTh || null,
        basePrice: basePrice === null || basePrice === undefined ? null : roundMoney(basePrice)
    });

    const fieldProps = (name) => ({
        id: `service-${name}`,
        'aria-required': REQUIRED_FIELDS.includes(name) ? 'true' : undefined,
        'aria-invalid': Boolean(errors[name]),
        'aria-describedby': errors[name] ? `service-${name}-error` : undefined,
        ...register(name)
    });

    const renderError = (name) => errors[name] && (
        <p id={`service-${name}-error`} className={FIELD_ERROR}>{errors[name].message}</p>
    );

    const inputClass = (name) => `${INPUT} ${errors[name] ? INPUT_INVALID : ''}`;

    return (
        <Modal
            open={isOpen}
            onClose={onClose}
            size="lg"
            title={isEditMode ? t('serviceManagement.modal.editTitle') : t('serviceManagement.modal.createTitle')}
            error={error}
            footer={(
                <>
                    <button type="button" onClick={onClose} className={BUTTON_SECONDARY}>{t('serviceManagement.modal.cancel')}</button>
                    <button type="submit" form={FORM_ID} disabled={isLoading} className={BUTTON_PRIMARY}>
                        {isLoading ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Save size={18} aria-hidden="true" />}
                        {isEditMode ? t('serviceManagement.modal.save') : t('serviceManagement.modal.create')}
                    </button>
                </>
            )}
        >
            <form id={FORM_ID} onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
                <p className="text-sm text-body">{t('common.requiredNote')}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="service-name" className={LABEL}>{t('serviceManagement.form.name')}<span aria-hidden="true"> *</span></label>
                        <input type="text" {...fieldProps('name')} className={inputClass('name')} placeholder={t('serviceManagement.form.namePlaceholder')} />
                        {renderError('name')}
                    </div>
                    <div>
                        <label htmlFor="service-nameTh" className={LABEL}>{t('serviceManagement.form.nameTh')}</label>
                        <input type="text" lang="th" {...fieldProps('nameTh')} className={inputClass('nameTh')} placeholder={t('serviceManagement.form.nameThPlaceholder')} />
                        {renderError('nameTh')}
                    </div>
                </div>

                <div>
                    <label htmlFor="service-description" className={LABEL}>{t('serviceManagement.form.description')}</label>
                    <textarea rows={2} {...fieldProps('description')} className={`${inputClass('description')} resize-none`} placeholder={t('serviceManagement.form.descriptionPlaceholder')} />
                    {renderError('description')}
                </div>

                <div>
                    <label htmlFor="service-descriptionTh" className={LABEL}>{t('serviceManagement.form.descriptionTh')}</label>
                    <textarea rows={2} lang="th" {...fieldProps('descriptionTh')} className={`${inputClass('descriptionTh')} resize-none`} placeholder={t('serviceManagement.form.descriptionThPlaceholder')} />
                    {renderError('descriptionTh')}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                        <label htmlFor="service-category" className={LABEL}>{t('serviceManagement.form.category')}<span aria-hidden="true"> *</span></label>
                        <select {...fieldProps('category')} className={inputClass('category')}>
                            {CATEGORIES.map(category => (
                                <option key={category} value={category}>{t(`serviceManagement.category.${category}`)}</option>
                            ))}
                        </select>
                        {renderError('category')}
                    </div>
                    <div>
                        <label htmlFor="service-basePrice" className={LABEL}>{t('serviceManagement.form.basePrice')}</label>
                        <input type="number" inputMode="decimal" min="0" step="0.01" {...fieldProps('basePrice')} className={`${inputClass('basePrice')} tabular-nums`} placeholder="0.00" />
                        {renderError('basePrice')}
                    </div>
                    <div>
                        <label htmlFor="service-duration" className={LABEL}>{t('serviceManagement.form.duration')}<span aria-hidden="true"> *</span></label>
                        <input type="number" inputMode="numeric" min="5" max="480" step="5" {...fieldProps('duration')} className={inputClass('duration')} />
                        {renderError('duration')}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label htmlFor="service-sortOrder" className={LABEL}>{t('serviceManagement.form.sortOrder')}<span aria-hidden="true"> *</span></label>
                        <input type="number" inputMode="numeric" min="0" step="1" {...fieldProps('sortOrder')} className={inputClass('sortOrder')} />
                        {renderError('sortOrder')}
                    </div>
                    <div className="flex items-center md:pt-6">
                        <label className="flex items-center gap-3 cursor-pointer min-h-[44px]">
                            <input type="checkbox" {...register('active')} className="h-5 w-5 rounded border-brand-light text-brand focus:ring-brand" />
                            <span className="text-sm font-medium text-body">{t('serviceManagement.form.active')}</span>
                        </label>
                    </div>
                </div>
            </form>
        </Modal>
    );
};

const tabClass = ({ selected }) => `flex min-h-[44px] items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand ${
    selected ? 'border-brand text-brand-dark' : 'border-transparent text-body hover:text-brand-dark'}`;

const ServiceManagementPage = () => {
    const { t, i18n } = useTranslation();
    const currentUser = useSession();
    const canEdit = SERVICE_EDITOR_ROLES.includes(currentUser?.role);

    const [tabIndex, setTabIndex] = useState(0); // 0 = Services, 1 = Procedures
    const [services, setServices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
    const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
    const [notice, setNotice] = useState(null); // { type: 'success' | 'error', text }

    const [formModal, setFormModal] = useState({ open: false, service: null });
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);

    const [togglingId, setTogglingId] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteError, setDeleteError] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const fetchServices = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const params = {};
            if (appliedFilters.category !== 'all') params.category = appliedFilters.category;
            if (appliedFilters.search.trim()) params.search = appliedFilters.search.trim();
            const res = await getServices(params);
            setServices(Array.isArray(res) ? res : []);
        } catch (error) {
            setServices([]);
            setLoadError(error.message || t('serviceManagement.error.loadFailed'));
        } finally {
            setLoading(false);
        }
    }, [appliedFilters, t]);

    useEffect(() => {
        fetchServices();
    }, [fetchServices]);

    useEffect(() => {
        if (!notice) return undefined;
        const timer = setTimeout(() => setNotice(null), 5000);
        return () => clearTimeout(timer);
    }, [notice]);

    const localized = (service, field) => (i18n.language === 'th' && service[`${field}Th`]) || service[field];

    const formatPrice = (price) => (price === null || price === undefined ? '-' : formatTHB(price));

    const applyFilters = (e) => {
        e.preventDefault();
        setAppliedFilters({ ...draftFilters });
    };

    const openForm = (service = null) => {
        setSaveError(null);
        setFormModal({ open: true, service });
    };

    const closeForm = () => setFormModal({ open: false, service: null });

    const handleFormSubmit = async (data) => {
        setIsSaving(true);
        setSaveError(null);
        try {
            if (formModal.service?.id) {
                await updateService(formModal.service.id, data);
                setNotice({ type: 'success', text: t('serviceManagement.success.updated') });
            } else {
                await createService(data);
                setNotice({ type: 'success', text: t('serviceManagement.success.created') });
            }
            closeForm();
            fetchServices();
        } catch (error) {
            setSaveError(toError(error, t('serviceManagement.error.saveFailed'), t));
        } finally {
            setIsSaving(false);
        }
    };

    const handleToggleStatus = async (service) => {
        // One request at a time per service: a double click would otherwise toggle it straight back
        if (togglingId) return;
        setTogglingId(service.id);
        try {
            await toggleServiceStatus(service.id);
            setNotice({ type: 'success', text: service.active ? t('serviceManagement.success.disabled') : t('serviceManagement.success.enabled') });
            fetchServices();
        } catch (error) {
            setNotice({ type: 'error', text: error.message || t('serviceManagement.error.toggleFailed') });
        } finally {
            setTogglingId(null);
        }
    };

    const requestDelete = (service) => {
        setDeleteError(null);
        setDeleteTarget(service);
    };

    const confirmDelete = async () => {
        setIsDeleting(true);
        setDeleteError(null);
        try {
            await deleteService(deleteTarget.id);
            setNotice({ type: 'success', text: t('serviceManagement.success.deleted') });
            setDeleteTarget(null);
            fetchServices();
        } catch (error) {
            setDeleteError(toError(error, t('serviceManagement.error.deleteFailed'), t));
        } finally {
            setIsDeleting(false);
        }
    };

    const renderCategory = (category) => (
        <span className="inline-block px-2 py-1 rounded-full border border-brand-light text-brand-dark text-xs font-medium">
            {t(`serviceManagement.category.${category}`, { defaultValue: category })}
        </span>
    );

    const renderStatus = (service) => (
        <span className={`flex items-center gap-1.5 text-sm font-medium ${service.active ? 'text-status-success' : 'text-status-danger'}`}>
            {service.active ? <CheckCircle size={16} aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
            {service.active ? t('serviceManagement.status.active') : t('serviceManagement.status.inactive')}
        </span>
    );

    const renderActions = (service) => {
        const name = localized(service, 'name');
        const toggleLabel = service.active ? t('serviceManagement.actions.disable') : t('serviceManagement.actions.enable');
        return (
            <div className="flex items-center justify-end gap-1">
                <button type="button" onClick={() => openForm(service)} className={ICON_BUTTON} aria-label={`${t('serviceManagement.actions.edit')}: ${name}`} title={t('serviceManagement.actions.edit')}>
                    <Edit size={18} aria-hidden="true" />
                </button>
                <button
                    type="button"
                    onClick={() => handleToggleStatus(service)}
                    disabled={Boolean(togglingId)}
                    aria-busy={togglingId === service.id}
                    className={ICON_BUTTON}
                    aria-label={`${toggleLabel}: ${name}`}
                    title={toggleLabel}
                >
                    {togglingId === service.id
                        ? <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                        : service.active ? <ToggleRight size={18} aria-hidden="true" /> : <ToggleLeft size={18} aria-hidden="true" />}
                </button>
                <button type="button" onClick={() => requestDelete(service)} className={ICON_BUTTON} aria-label={`${t('serviceManagement.actions.delete')}: ${name}`} title={t('serviceManagement.actions.delete')}>
                    <Trash2 size={18} aria-hidden="true" />
                </button>
            </div>
        );
    };

    return (
        <DashboardLayout title={t('serviceManagement.title')}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-semibold leading-[1.4] text-brand-dark flex items-center gap-3">
                        <Stethoscope className="text-brand" aria-hidden="true" />
                        {t('serviceManagement.title')}
                    </h1>
                    <p className="text-body mt-1">{t('serviceManagement.subtitle')}</p>
                </div>
                {canEdit && tabIndex === 0 && (
                    <button type="button" onClick={() => openForm()} className={BUTTON_PRIMARY}>
                        <Plus size={20} aria-hidden="true" />
                        {t('serviceManagement.addService')}
                    </button>
                )}
            </div>

            <TabGroup selectedIndex={tabIndex} onChange={setTabIndex}>
                <TabList aria-label={t('serviceManagement.tabs.label')} className="mb-6 flex overflow-x-auto border-b border-brand-light">
                    <Tab className={tabClass}><Stethoscope size={16} aria-hidden="true" />{t('serviceManagement.tabs.services')}</Tab>
                    <Tab className={tabClass}><ClipboardList size={16} aria-hidden="true" />{t('serviceManagement.tabs.procedures')}</Tab>
                    <Tab className={tabClass}><Settings size={16} aria-hidden="true" />{t('serviceManagement.tabs.settings')}</Tab>
                </TabList>
                <TabPanels>
                <TabPanel>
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

            <form onSubmit={applyFilters} className={`${CARD} p-4 mb-6`}>
                <div className="flex flex-col md:flex-row gap-4 md:items-end">
                    <div className="flex-grow">
                        <label htmlFor="service-search" className={LABEL}>{t('serviceManagement.filters.search')}</label>
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand h-5 w-5" aria-hidden="true" />
                            <input
                                id="service-search"
                                type="search"
                                placeholder={t('serviceManagement.searchPlaceholder')}
                                value={draftFilters.search}
                                onChange={(e) => setDraftFilters(prev => ({ ...prev, search: e.target.value }))}
                                className={`${INPUT} pl-10`}
                            />
                        </div>
                    </div>
                    <div>
                        <label htmlFor="service-category-filter" className={LABEL}>{t('serviceManagement.filters.category')}</label>
                        <select
                            id="service-category-filter"
                            value={draftFilters.category}
                            onChange={(e) => setDraftFilters(prev => ({ ...prev, category: e.target.value }))}
                            className={INPUT}
                        >
                            <option value="all">{t('serviceManagement.category.all')}</option>
                            {CATEGORIES.map(category => (
                                <option key={category} value={category}>{t(`serviceManagement.category.${category}`)}</option>
                            ))}
                        </select>
                    </div>
                    <button type="submit" className={BUTTON_PRIMARY}>{t('serviceManagement.filter')}</button>
                </div>
            </form>

            {loading ? (
                <div className="flex justify-center py-20" role="status" aria-label={t('serviceManagement.loading')}>
                    <Loader2 className="h-10 w-10 text-brand animate-spin" aria-hidden="true" />
                </div>
            ) : loadError ? (
                <ErrorNotice error={loadError} onRetry={fetchServices} />
            ) : services.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-brand-light p-12 text-center">
                    <Stethoscope className="h-12 w-12 text-brand mx-auto mb-4" aria-hidden="true" />
                    <h2 className="text-lg font-semibold leading-[1.4] text-brand-dark">{t('serviceManagement.noServices')}</h2>
                    <p className="text-body mt-1">{t('serviceManagement.noServicesDesc')}</p>
                </div>
            ) : (
                <>
                    <div className={`hidden lg:block ${CARD} overflow-x-auto`}>
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-brand-light text-brand-dark text-sm">
                                    <th scope="col" className="px-6 py-4 font-medium">{t('serviceManagement.table.name')}</th>
                                    <th scope="col" className="px-6 py-4 font-medium">{t('serviceManagement.table.category')}</th>
                                    <th scope="col" className="px-6 py-4 font-medium">{t('serviceManagement.table.price')}</th>
                                    <th scope="col" className="px-6 py-4 font-medium">{t('serviceManagement.table.duration')}</th>
                                    <th scope="col" className="px-6 py-4 font-medium">{t('serviceManagement.table.status')}</th>
                                    {canEdit && <th scope="col" className="px-6 py-4 font-medium text-right">{t('serviceManagement.table.actions')}</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-light">
                                {services.map((service) => (
                                    <tr key={service.id} className="hover:bg-brand-light/30 transition-colors">
                                        <td className="px-6 py-4">
                                            <div className="font-medium text-body">{localized(service, 'name')}</div>
                                            {localized(service, 'description') && (
                                                <div className="text-sm text-body/80 truncate max-w-xs">{localized(service, 'description')}</div>
                                            )}
                                        </td>
                                        <td className="px-6 py-4">{renderCategory(service.category)}</td>
                                        <td className="px-6 py-4 text-body tabular-nums">{formatPrice(service.basePrice)}</td>
                                        <td className="px-6 py-4 text-body">
                                            <span className="flex items-center gap-1">
                                                <Clock size={14} className="text-brand" aria-hidden="true" />
                                                {service.duration} {t('serviceManagement.minutes')}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4">{renderStatus(service)}</td>
                                        {canEdit && <td className="px-6 py-4">{renderActions(service)}</td>}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <ul className="lg:hidden space-y-4">
                        {services.map((service) => (
                            <li key={service.id} className={`${CARD} p-5`}>
                                <div className="flex justify-between items-start gap-3 mb-3">
                                    <div className="min-w-0">
                                        <h2 className="font-medium text-brand-dark break-words">{localized(service, 'name')}</h2>
                                        <p className="text-sm text-body tabular-nums">{formatPrice(service.basePrice)} · {service.duration} {t('serviceManagement.minutes')}</p>
                                    </div>
                                    {renderCategory(service.category)}
                                </div>
                                <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-brand-light">
                                    {renderStatus(service)}
                                    {canEdit && renderActions(service)}
                                </div>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            {canEdit && (
                <>
                    <ServiceFormModal
                        isOpen={formModal.open}
                        onClose={closeForm}
                        onSubmit={handleFormSubmit}
                        initialData={formModal.service}
                        isLoading={isSaving}
                        error={saveError}
                    />

                    <Modal
                        open={Boolean(deleteTarget)}
                        onClose={() => setDeleteTarget(null)}
                        size="sm"
                        title={t('serviceManagement.modal.deleteTitle')}
                        error={deleteError}
                        footer={(
                            <>
                                <button type="button" onClick={() => setDeleteTarget(null)} className={BUTTON_SECONDARY}>{t('serviceManagement.modal.cancel')}</button>
                                <button type="button" onClick={confirmDelete} disabled={isDeleting} className={BUTTON_DANGER}>
                                    {isDeleting ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <Trash2 size={18} aria-hidden="true" />}
                                    {t('serviceManagement.modal.delete')}
                                </button>
                            </>
                        )}
                    >
                        <p className="text-body">
                            {t('serviceManagement.modal.deleteConfirm', { name: deleteTarget ? localized(deleteTarget, 'name') : '' })}
                            {' '}{t('serviceManagement.modal.deleteWarning')}
                        </p>
                    </Modal>
                </>
            )}
                </TabPanel>
                <TabPanel>
                    <ProceduresPanel canEdit={canEdit} />
                </TabPanel>
                <TabPanel>
                    <ClinicSettingsPanel canEdit={canEdit} />
                </TabPanel>
                </TabPanels>
            </TabGroup>
        </DashboardLayout>
    );
};

export default ServiceManagementPage;
