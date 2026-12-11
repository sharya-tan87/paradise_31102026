import React, { useState } from 'react';
import {
    FileText, Download, Calendar, FileSpreadsheet, File, Loader2, DollarSign, TrendingUp, AlertCircle, CheckCircle
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import { BUTTON_PRIMARY, CARD, FIELD_ERROR, INPUT, INPUT_INVALID, LABEL } from '../components/ui/styles';
import api from '../services/api';
import { clinicNow, toLocalDateString, todayLocal } from '../utils/date';

const REPORT_DEFINITIONS = [
    { id: 'p-and-l', icon: <DollarSign className="h-5 w-5 text-brand" aria-hidden="true" /> },
    { id: 'daily-collections', icon: <Calendar className="h-5 w-5 text-brand" aria-hidden="true" /> },
    { id: 'monthly-summary', icon: <TrendingUp className="h-5 w-5 text-brand" aria-hidden="true" /> }
];

const FORMATS = [
    { id: 'pdf', label: 'PDF', icon: <File className="h-5 w-5 text-brand" aria-hidden="true" /> },
    { id: 'csv', label: 'CSV', icon: <FileSpreadsheet className="h-5 w-5 text-brand" aria-hidden="true" /> }
];

const oneMonthAgo = () => {
    const date = clinicNow();
    date.setMonth(date.getMonth() - 1);
    return toLocalDateString(date);
};

const saveBlob = (blob, filename) => {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
};

const optionClass = (selected) => `flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-brand ${selected
    ? 'border-brand bg-brand-light/40'
    : 'border-brand-light bg-white hover:border-brand'
    }`;

const ReportsPage = () => {
    const { t, i18n } = useTranslation();
    const [selectedReport, setSelectedReport] = useState('p-and-l');
    const [startDate, setStartDate] = useState(oneMonthAgo);
    const [endDate, setEndDate] = useState(todayLocal);
    const [format, setFormat] = useState('pdf');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [downloaded, setDownloaded] = useState('');

    const rangeError = startDate && endDate && startDate > endDate ? t('reportsPage.errors.dateRange') : '';
    const missingDates = !startDate || !endDate;

    const handleGenerateReport = async (e) => {
        e.preventDefault();
        if (rangeError || missingDates) return;
        setLoading(true);
        setError('');
        setDownloaded('');
        try {
            const response = await api.get(`/reports/${selectedReport}`, {
                // The file is written in the language the manager is using (the API defaults to Thai).
                params: { startDate, endDate, format, lang: i18n.language?.startsWith('en') ? 'en' : 'th' },
                responseType: 'blob'
            });
            const filename = `${selectedReport}_${startDate}_${endDate}.${format}`;
            saveBlob(response.data, filename);
            setDownloaded(filename);
        } catch (err) {
            setError(err.message || t('reportsPage.errors.generateFailed'));
        } finally {
            setLoading(false);
        }
    };

    const selectedReportName = t(`reportsPage.types.${selectedReport}.name`);

    return (
        <DashboardLayout title={t('reportsPage.title')}>
            <div className="flex flex-col h-full">
                <div className="mb-8">
                    <h1 className="text-2xl sm:text-3xl font-semibold leading-[1.4] text-brand-dark flex items-center gap-3">
                        <FileText className="text-brand" aria-hidden="true" />
                        {t('reportsPage.title')}
                    </h1>
                    <p className="text-body mt-1">{t('reportsPage.subtitle')}</p>
                </div>

                <form onSubmit={handleGenerateReport} className={`${CARD} p-6 space-y-6`} noValidate>
                    <fieldset>
                        <legend className="block text-sm font-medium text-brand-dark mb-3">{t('reportsPage.selectType')}</legend>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {REPORT_DEFINITIONS.map(({ id, icon }) => {
                                const selected = selectedReport === id;
                                return (
                                    <label key={id} className={`${optionClass(selected)} flex-col items-start`}>
                                        <input
                                            type="radio"
                                            name="report"
                                            value={id}
                                            checked={selected}
                                            onChange={() => setSelectedReport(id)}
                                            className="sr-only"
                                        />
                                        <span className="flex items-center gap-3">
                                            <span className="p-2 rounded-lg bg-brand-light">{icon}</span>
                                            <span className="font-medium text-brand-dark">{t(`reportsPage.types.${id}.name`)}</span>
                                        </span>
                                        <span className="text-sm text-body">{t(`reportsPage.types.${id}.desc`)}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </fieldset>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label htmlFor="report-start" className={LABEL}>{t('reportsPage.startDate')}</label>
                            <input
                                id="report-start"
                                type="date"
                                required
                                value={startDate}
                                max={endDate || undefined}
                                onChange={(e) => setStartDate(e.target.value)}
                                aria-invalid={Boolean(rangeError)}
                                aria-describedby={rangeError ? 'report-range-error' : undefined}
                                className={`${INPUT} ${rangeError ? INPUT_INVALID : ''}`}
                            />
                        </div>
                        <div>
                            <label htmlFor="report-end" className={LABEL}>{t('reportsPage.endDate')}</label>
                            <input
                                id="report-end"
                                type="date"
                                required
                                value={endDate}
                                min={startDate || undefined}
                                onChange={(e) => setEndDate(e.target.value)}
                                aria-invalid={Boolean(rangeError)}
                                aria-describedby={rangeError ? 'report-range-error' : undefined}
                                className={`${INPUT} ${rangeError ? INPUT_INVALID : ''}`}
                            />
                        </div>
                        {(rangeError || missingDates) && (
                            <p id="report-range-error" role="alert" className={`${FIELD_ERROR} md:col-span-2`}>
                                {rangeError || t('reportsPage.errors.datesRequired')}
                            </p>
                        )}
                    </div>

                    <fieldset>
                        <legend className="block text-sm font-medium text-brand-dark mb-3">{t('reportsPage.exportFormat')}</legend>
                        <div className="flex flex-wrap gap-4">
                            {FORMATS.map(({ id, label, icon }) => (
                                <label key={id} className={optionClass(format === id)}>
                                    <input
                                        type="radio"
                                        name="format"
                                        value={id}
                                        checked={format === id}
                                        onChange={() => setFormat(id)}
                                        className="h-4 w-4 text-brand focus:ring-brand"
                                    />
                                    {icon}
                                    <span className="font-medium text-brand-dark">{label}</span>
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    {/* Always mounted so screen readers hear the confirmation; only its text changes. */}
                    <div
                        role="status"
                        aria-live="polite"
                        className={downloaded ? 'p-4 rounded-lg border border-status-success bg-white text-status-success flex items-center gap-3' : 'sr-only'}
                    >
                        {downloaded && (
                            <>
                                <CheckCircle size={20} aria-hidden="true" />
                                {t('reportsPage.downloaded', { filename: downloaded })}
                            </>
                        )}
                    </div>

                    {error && (
                        <div role="alert" className="p-4 rounded-lg border border-status-danger bg-white text-status-danger flex items-center gap-3">
                            <AlertCircle size={20} aria-hidden="true" />
                            {error}
                        </div>
                    )}

                    <div className="pt-4 border-t border-brand-light">
                        <button type="submit" disabled={loading || Boolean(rangeError) || missingDates} className={`${BUTTON_PRIMARY} w-full md:w-auto`}>
                            {loading ? <Loader2 className="animate-spin" size={20} aria-hidden="true" /> : <Download size={20} aria-hidden="true" />}
                            {loading ? t('reportsPage.generating') : t('reportsPage.generate')}
                        </button>
                    </div>
                </form>

                <section className="mt-8 bg-brand-light/40 rounded-xl p-6 border border-brand-light">
                    <h2 className="font-medium text-brand-dark mb-2">{t('reportsPage.about', { name: selectedReportName })}</h2>
                    <p className="text-body text-sm">{t(`reportsPage.descriptions.${selectedReport}`)}</p>
                </section>
            </div>
        </DashboardLayout>
    );
};

export default ReportsPage;
