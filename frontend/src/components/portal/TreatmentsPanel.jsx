import React from 'react';
import { FileText, Link2Off } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import StatusBadge from '../StatusBadge';
import ErrorNotice from '../ui/ErrorNotice';
import { formatDate } from '../clinical/format';
import { getPatientProcedureLabel } from '../../config/procedureCodes';
import { useToothNumbering } from '../../utils/useClinicSettings';
import { SectionLoading, EmptyState } from './PortalStates';

const byDateDescending = (a, b) => String(b.treatmentDate || '').localeCompare(String(a.treatmentDate || ''));

/** The signed-in patient's treatment history. `resource` is usePortalResource(getPortalTreatments). */
const TreatmentsPanel = ({ resource }) => {
    const { t, i18n } = useTranslation();
    const { data, loading, error, reload } = resource;
    // Stored tooth numbers are Universal; shown in the clinic's system, which the text names
    const { formatTeeth } = useToothNumbering();

    if (loading) return <SectionLoading />;
    if (error) {
        return <ErrorNotice error={error} title={t('patientDashboard.treatments.loadFailed')} onRetry={reload} />;
    }
    if (data?.linked === false) {
        return <EmptyState icon={Link2Off}>{t('patientDashboard.treatments.notLinked')}</EmptyState>;
    }

    // The server sends the names (never prices) of the procedures in this patient's own records.
    const procedureNames = data?.procedures || [];
    const treatments = [...(data?.treatments || [])].sort(byDateDescending);
    if (treatments.length === 0) {
        return <EmptyState icon={FileText}>{t('patientDashboard.treatments.empty')}</EmptyState>;
    }

    return (
        <ul className="space-y-3">
            {treatments.map((treatment) => {
                const procedures = (treatment.procedureCodes || [])
                    .map((code) => getPatientProcedureLabel(procedureNames, code, i18n.language))
                    .join(', ');
                const teeth = formatTeeth(treatment.toothNumbers);
                return (
                    <li key={treatment.id} className="rounded-xl border border-brand-light bg-white p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="font-medium text-brand-dark">
                                {formatDate(treatment.treatmentDate, i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })}
                            </p>
                            <StatusBadge status={treatment.status} type="treatment" size="md" audience="patient" />
                        </div>
                        <p className="mt-2 text-body">{treatment.description || procedures || t('patientDashboard.treatments.general')}</p>
                        {treatment.description && procedures && <p className="mt-1 text-sm text-body">{procedures}</p>}
                        <p className="mt-1 text-sm text-body">
                            {[
                                teeth && t('patientDashboard.treatments.teeth', { teeth }),
                                treatment.dentistName && t('patientDashboard.treatments.dentist', { name: treatment.dentistName }),
                            ].filter(Boolean).join(' • ')}
                        </p>
                    </li>
                );
            })}
        </ul>
    );
};

export default TreatmentsPanel;
