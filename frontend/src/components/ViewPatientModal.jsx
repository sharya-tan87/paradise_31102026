import React, { useEffect, useState } from 'react';
import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { User, Phone, Mail, MapPin, Calendar, Heart, AlertCircle, Pill, FileText, Banknote, Loader2, KeyRound, CalendarPlus, Stethoscope } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import ErrorNotice from './ui/ErrorNotice';
import StatusBadge from './StatusBadge';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from './ui/styles';
import { getTreatments, getInvoices } from '../services/api';
import useSession from '../utils/useSession';
import { ageInYears, formatCurrency, formatDate, patientTitle, personName } from './clinical/format';
import useProcedures from '../utils/useProcedures';
import { useToothNumbering } from '../utils/useClinicSettings';
import PortalAccountValue from './portal/PortalAccountValue';

const asList = (response) => (Array.isArray(response) ? response : response?.data || []);

const InfoRow = ({ icon, label, children }) => (
    <div className="flex gap-3">
        <span className="mt-0.5 text-brand" aria-hidden="true">{icon}</span>
        <div>
            <dt className="text-sm font-medium text-brand-dark">{label}</dt>
            <dd className="whitespace-pre-line text-sm text-body">{children}</dd>
        </div>
    </div>
);

const ICON_SIZE = 16;
// Invoices are not available to dentists (backend role policy)
const BILLING_ROLES = ['staff', 'manager', 'admin'];

// Mounted only while open: history is loaded fresh for every open and never shows another patient's data
const ViewPatientDialog = ({ onClose, patient, onBookAppointment, onAddTreatment }) => {
    const { t, i18n } = useTranslation();
    const { labelFor: procedureLabel } = useProcedures();
    const { formatTeeth } = useToothNumbering();
    const canBill = BILLING_ROLES.includes(useSession()?.role);
    const [treatments, setTreatments] = useState([]);
    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);
    const { hn } = patient;

    useEffect(() => {
        let cancelled = false;
        Promise.all([getTreatments({ patientHN: hn }), canBill ? getInvoices({ patientHN: hn }) : []])
            .then(([treatmentsResponse, invoicesResponse]) => {
                if (cancelled) return;
                setTreatments(asList(treatmentsResponse));
                setInvoices(asList(invoicesResponse));
                setLoadError(null);
            })
            .catch((error) => {
                if (cancelled) return;
                setTreatments([]);
                setInvoices([]);
                setLoadError(error);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [hn, canBill, reloadKey]);

    const retry = () => {
        setLoading(true);
        setLoadError(null);
        setReloadKey((key) => key + 1);
    };

    const age = ageInYears(patient.dateOfBirth);
    const na = t('viewPatient.notAvailable');

    const tabClass = ({ selected }) =>
        `flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${selected
            ? 'border-brand text-brand-dark'
            : 'border-transparent text-body hover:text-brand-dark'}`;

    const historyState = (emptyIcon, emptyText, items, render) => {
        if (loading) {
            return (
                <div className="flex justify-center py-10" role="status">
                    <Loader2 className="animate-spin text-brand" aria-hidden="true" />
                    <span className="sr-only">{t('viewPatient.loading')}</span>
                </div>
            );
        }
        if (loadError) {
            return <ErrorNotice error={loadError} title={t('viewPatient.loadFailed')} onRetry={retry} />;
        }
        if (items.length === 0) {
            return (
                <div className="rounded-xl border border-dashed border-brand-light py-10 text-center text-body">
                    <span className="mb-2 flex justify-center text-brand" aria-hidden="true">{emptyIcon}</span>
                    {emptyText}
                </div>
            );
        }
        return <ul className="space-y-4">{items.map(render)}</ul>;
    };

    const title = (
        <span className="flex flex-wrap items-center gap-3">
            {patientTitle(patient.title, t)} {personName(patient)}
            <span className="rounded-full bg-brand-light px-2.5 py-1 text-xs font-medium tracking-wide text-brand-dark">{patient.hn}</span>
        </span>
    );

    return (
        <Modal
            open
            onClose={onClose}
            title={title}
            size="xl"
            footer={(
                <>
                    <button type="button" onClick={onClose} className={`${BUTTON_SECONDARY} sm:mr-auto`}>{t('viewPatient.close')}</button>
                    {onAddTreatment && (
                        <button type="button" onClick={() => onAddTreatment(patient)} className={BUTTON_SECONDARY}>
                            <Stethoscope size={18} aria-hidden="true" />
                            {t('clinicalFlow.patient.addTreatment')}
                        </button>
                    )}
                    {onBookAppointment && (
                        <button type="button" onClick={() => onBookAppointment(patient)} className={BUTTON_PRIMARY}>
                            <CalendarPlus size={18} aria-hidden="true" />
                            {t('clinicalFlow.patient.bookAppointment')}
                        </button>
                    )}
                </>
            )}
        >
            <p className="mb-4 text-sm text-body">
                {patient.gender ? t(`patientForm.options.${patient.gender}`) : '-'} • {age === null ? '-' : t('viewPatient.age', { count: age })}
            </p>

            <TabGroup>
                <TabList className="mb-6 flex overflow-x-auto border-b border-brand-light">
                    <Tab className={tabClass}><User size={ICON_SIZE} aria-hidden="true" />{t('viewPatient.tabs.overview')}</Tab>
                    <Tab className={tabClass}><FileText size={ICON_SIZE} aria-hidden="true" />{t('viewPatient.tabs.treatments')}</Tab>
                    {canBill && <Tab className={tabClass}><Banknote size={ICON_SIZE} aria-hidden="true" />{t('viewPatient.tabs.billing')}</Tab>}
                </TabList>

                <TabPanels>
                    <TabPanel className="space-y-6">
                        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                            <section className="rounded-xl border border-brand-light p-5">
                                <h3 className="mb-4 text-sm font-medium uppercase tracking-wide text-brand">{t('viewPatient.contactInfo')}</h3>
                                <dl className="space-y-4">
                                    <InfoRow icon={<Phone size={ICON_SIZE} />} label={t('patientForm.fields.phone')}>{patient.phone || na}</InfoRow>
                                    <InfoRow icon={<Mail size={ICON_SIZE} />} label={t('patientForm.fields.email')}>{patient.email || na}</InfoRow>
                                    <InfoRow icon={<MapPin size={ICON_SIZE} />} label={t('patientForm.fields.address')}>{patient.address || na}</InfoRow>
                                    <InfoRow icon={<KeyRound size={ICON_SIZE} />} label={t('viewPatient.portalAccount')}><PortalAccountValue hn={hn} /></InfoRow>
                                </dl>
                            </section>
                            <section className="rounded-xl border border-brand-light p-5">
                                <h3 className="mb-4 text-sm font-medium uppercase tracking-wide text-brand">{t('viewPatient.personalDetails')}</h3>
                                <dl className="space-y-4">
                                    <InfoRow icon={<Calendar size={ICON_SIZE} />} label={t('patientForm.fields.dateOfBirth')}>
                                        {formatDate(patient.dateOfBirth, i18n.language, { year: 'numeric', month: 'long', day: 'numeric' })}
                                    </InfoRow>
                                    <InfoRow icon={<AlertCircle size={ICON_SIZE} />} label={t('viewPatient.emergencyContact')}>
                                        {[patient.emergencyContactName, patient.emergencyContactPhone].filter(Boolean).join(' • ') || na}
                                    </InfoRow>
                                </dl>
                            </section>
                        </div>

                        <section className="rounded-xl border border-brand-light p-5">
                            <h3 className="mb-4 text-sm font-medium uppercase tracking-wide text-brand">{t('viewPatient.medicalProfile')}</h3>
                            <dl className="grid grid-cols-1 gap-4 md:grid-cols-3">
                                <div className={`rounded-lg border p-4 ${patient.allergies ? 'border-status-danger/50' : 'border-brand-light'}`}>
                                    <dt className={`mb-2 flex items-center gap-2 text-sm font-medium ${patient.allergies ? 'text-status-danger' : 'text-brand-dark'}`}>
                                        <AlertCircle size={ICON_SIZE} aria-hidden="true" /> {t('patientForm.fields.allergies')}
                                    </dt>
                                    <dd className="text-sm text-body">{patient.allergies || t('viewPatient.noAllergies')}</dd>
                                </div>
                                <div className="rounded-lg border border-brand-light p-4">
                                    <dt className="mb-2 flex items-center gap-2 text-sm font-medium text-brand-dark">
                                        <Heart size={ICON_SIZE} className="text-brand" aria-hidden="true" /> {t('patientForm.fields.medicalHistory')}
                                    </dt>
                                    <dd className="text-sm text-body">{patient.medicalHistory || t('viewPatient.noHistory')}</dd>
                                </div>
                                <div className="rounded-lg border border-brand-light p-4">
                                    <dt className="mb-2 flex items-center gap-2 text-sm font-medium text-brand-dark">
                                        <Pill size={ICON_SIZE} className="text-brand" aria-hidden="true" /> {t('patientForm.fields.currentMedications')}
                                    </dt>
                                    <dd className="text-sm text-body">{patient.currentMedications || t('viewPatient.noMedications')}</dd>
                                </div>
                            </dl>
                        </section>
                    </TabPanel>

                    <TabPanel>
                        {historyState(<FileText className="h-10 w-10" />, t('viewPatient.noTreatments'), treatments, (treatment) => (
                            <li key={treatment.id} className="flex flex-col justify-between gap-4 rounded-xl border border-brand-light p-4 sm:flex-row">
                                <div>
                                    <div className="mb-1 flex items-center gap-2">
                                        <StatusBadge status={treatment.status} type="treatment" />
                                        <span className="text-sm text-body">{formatDate(treatment.treatmentDate, i18n.language)}</span>
                                    </div>
                                    <p className="font-medium text-brand-dark">
                                        {(treatment.procedureCodes || []).map(procedureLabel).join(', ') || t('viewPatient.generalTreatment')}
                                    </p>
                                    <p className="mt-1 text-sm text-body">
                                        {t('viewPatient.dentist')}: {personName(treatment.dentist) || na}
                                        {' • '}
                                        {t('viewPatient.teeth')}: {formatTeeth(treatment.toothNumbers) || '-'}
                                    </p>
                                </div>
                                {canBill && (
                                    <div className="sm:text-right">
                                        <p className="text-lg font-medium text-brand-dark">{formatCurrency(treatment.estimatedCost, i18n.language)}</p>
                                        <p className="text-xs text-body">{t('viewPatient.estimatedCost')}</p>
                                    </div>
                                )}
                            </li>
                        ))}
                    </TabPanel>

                    {canBill && (
                        <TabPanel>
                            {historyState(<Banknote className="h-10 w-10" />, t('viewPatient.noInvoices'), invoices, (invoice) => (
                                <li key={invoice.id} className="flex flex-col justify-between gap-4 rounded-xl border border-brand-light p-4 sm:flex-row">
                                    <div>
                                        <p className="font-medium text-brand-dark">{t('viewPatient.invoiceNumber', { number: invoice.invoiceNumber })}</p>
                                        <p className="text-sm text-body">{formatDate(invoice.invoiceDate, i18n.language)}</p>
                                    </div>
                                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:text-right">
                                        <dt className="text-body">{t('viewPatient.total')}</dt>
                                        <dd className="font-medium text-brand-dark">{formatCurrency(invoice.totalAmount, i18n.language)}</dd>
                                        <dt className="text-body">{t('viewPatient.paid')}</dt>
                                        <dd className="text-body">{formatCurrency(invoice.amountPaid, i18n.language)}</dd>
                                        <dt className="text-body">{t('viewPatient.balance')}</dt>
                                        <dd className="text-body">{formatCurrency(invoice.balance ?? Number(invoice.totalAmount) - Number(invoice.amountPaid || 0), i18n.language)}</dd>
                                        <dt className="sr-only">{t('viewPatient.paymentStatusLabel')}</dt>
                                        <dd className="col-span-2 sm:justify-self-end"><StatusBadge status={invoice.paymentStatus} type="invoice" /></dd>
                                    </dl>
                                </li>
                            ))}
                        </TabPanel>
                    )}
                </TabPanels>
            </TabGroup>
        </Modal>
    );
};

/** Patient overview with treatment / billing history; `onBookAppointment(patient)` and
 * `onAddTreatment(patient)` add those actions to the footer. */
const ViewPatientModal = ({ isOpen, onClose, patient, onBookAppointment, onAddTreatment }) => (
    isOpen && patient ? (
        <ViewPatientDialog
            key={patient.hn}
            onClose={onClose}
            patient={patient}
            onBookAppointment={onBookAppointment}
            onAddTreatment={onAddTreatment}
        />
    ) : null
);

export default ViewPatientModal;
