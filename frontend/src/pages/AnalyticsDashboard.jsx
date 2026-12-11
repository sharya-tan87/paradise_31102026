import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
    DollarSign, Users, Calendar, TrendingUp, RefreshCw, BarChart3, FileText, ArrowUpRight, ArrowDownRight, Minus
} from 'lucide-react';
import {
    LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer
} from 'recharts';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import ErrorNotice from '../components/ui/ErrorNotice';
import { BUTTON_PRIMARY, CARD, ICON_BUTTON, INPUT, LABEL } from '../components/ui/styles';
import { getDashboardAnalytics } from '../services/api';
import { formatTHB } from '../utils/money';
import { formatCount, formatDate, formatMonthLabel, localeFor } from '../components/clinical/format';
import tailwindConfig from '../../tailwind.config.js';

// Chart colours come from the Tailwind brand tokens so the charts can never drift off-palette.
const { brand, white, status: statusColors } = tailwindConfig.theme.extend.colors;

// One distinct fill per appointment status. In-flow states use the brand palette; the status
// tokens mark outcomes that carry meaning (in progress, completed, cancelled), as in StatusBadge.
// The light slice gets a teal outline so it still separates from the white card.
const STATUS_FILLS = {
    scheduled: { fill: brand.light, stroke: brand.DEFAULT },
    confirmed: { fill: brand.DEFAULT },
    'in-progress': { fill: statusColors.warning },
    completed: { fill: statusColors.success },
    cancelled: { fill: statusColors.danger },
    'no-show': { fill: brand.dark }
};
const DEFAULT_FILL = { fill: brand.light, stroke: brand.DEFAULT };

const AXIS_PROPS = {
    stroke: brand.dark,
    fontSize: 12,
    tickLine: false,
    axisLine: { stroke: brand.light }
};

// Short axis labels such as ฿1.5k; one decimal keeps neighbouring ticks distinct.
const formatAxisBaht = (value) => (value >= 1000
    ? `฿${(value / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })}k`
    : `฿${value}`);

const TOOLTIP_STYLE = {
    backgroundColor: white,
    border: `1px solid ${brand.light}`,
    borderRadius: '8px'
};

const TREND_STYLES = {
    up: { className: 'text-status-success', Icon: ArrowUpRight },
    down: { className: 'text-status-danger', Icon: ArrowDownRight },
    flat: { className: 'text-body', Icon: Minus }
};

const roundOne = (value) => Math.round(value * 10) / 10;

/**
 * Change against the preceding period of equal length: a percentage for amounts and counts,
 * percentage points for rates. Returns null when there is nothing to compare against.
 */
const computeTrend = (current, previous, { points = false } = {}) => {
    const now = Number(current);
    const before = previous === null || previous === undefined ? NaN : Number(previous);
    if (!Number.isFinite(now) || !Number.isFinite(before)) return null;
    let change;
    if (points) {
        change = roundOne(now - before);
    } else if (before === 0) {
        if (now !== 0) return null;
        change = 0;
    } else {
        change = roundOne(((now - before) / before) * 100);
    }
    return { change, direction: change > 0 ? 'up' : change < 0 ? 'down' : 'flat', points };
};

const TrendLine = ({ trend, previousRange, language, t }) => {
    if (!trend) {
        return <p className="text-xs text-body mt-1">{t('executiveDashboard.trend.noPrevious', { range: previousRange })}</p>;
    }
    const { className, Icon } = TREND_STYLES[trend.direction];
    const magnitude = Math.abs(trend.change).toLocaleString(localeFor(language), { maximumFractionDigits: 1 });
    const sign = trend.direction === 'up' ? '+' : trend.direction === 'down' ? '−' : '';
    const change = trend.points
        ? t('executiveDashboard.trend.points', { value: `${sign}${magnitude}` })
        : `${sign}${magnitude}%`;
    return (
        <p className={`text-xs mt-1 flex items-center gap-1 ${className}`}>
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('executiveDashboard.trend.vsPrevious', { change, range: previousRange })}</span>
        </p>
    );
};

/** Placeholder while data loads: announced as a status with a label, drawn as a pulse. */
const LoadingSkeleton = ({ label, className = '', children }) => (
    <div role="status" className={className}>
        <span className="sr-only">{label}</span>
        <div className="animate-pulse" aria-hidden="true">{children}</div>
    </div>
);

/** Screen-reader alternative to a chart: the same figures as a table. */
const ChartDataTable = ({ caption, headers, rows }) => (
    <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
            <tr>
                {headers.map((header) => <th key={header} scope="col">{header}</th>)}
            </tr>
        </thead>
        <tbody>
            {rows.map(([first, ...rest]) => (
                <tr key={first}>
                    <th scope="row">{first}</th>
                    {rest.map((cell, index) => <td key={index}>{cell}</td>)}
                </tr>
            ))}
        </tbody>
    </table>
);

const KPICard = ({ title, value, icon, loading, loadingLabel, caption, footer }) => (
    <div className={`${CARD} p-6`}>
        {loading ? (
            <LoadingSkeleton label={loadingLabel}>
                <div className="h-4 bg-brand-light rounded w-1/2 mb-3"></div>
                <div className="h-8 bg-brand-light rounded w-3/4"></div>
            </LoadingSkeleton>
        ) : (
            <>
                <div className="flex items-center gap-3 mb-2">
                    <div className="bg-brand-light p-2 rounded-lg">{icon}</div>
                    <div className="min-w-0">
                        <span className="block text-body text-sm font-medium">{title}</span>
                        {caption && <span className="block text-xs text-brand">{caption}</span>}
                    </div>
                </div>
                <p className="text-3xl font-semibold tracking-tight text-brand-dark">{value}</p>
                {footer}
            </>
        )}
    </div>
);

const ChartCard = ({ title, loading, loadingLabel, isEmpty, emptyText, dataTable, className = '', children }) => (
    <section className={`${CARD} p-6 ${className}`}>
        <h2 className="text-lg font-semibold leading-[1.4] text-brand-dark mb-4">{title}</h2>
        {loading ? (
            <LoadingSkeleton label={loadingLabel}>
                <div className="bg-brand-light/50 rounded-lg h-64 w-full"></div>
            </LoadingSkeleton>
        ) : isEmpty ? (
            <p className="h-64 flex items-center justify-center text-body">{emptyText}</p>
        ) : (
            <>
                {children}
                {dataTable && <ChartDataTable {...dataTable} />}
            </>
        )}
    </section>
);

const AnalyticsDashboard = () => {
    const { t, i18n } = useTranslation();
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [dateRange, setDateRange] = useState('6months');
    const [data, setData] = useState(null);

    const fetchData = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            setData(await getDashboardAnalytics({ dateRange }));
        } catch (error) {
            setData(null);
            setLoadError(error.message || t('executiveDashboard.errors.loadFailed'));
        } finally {
            setLoading(false);
        }
    }, [dateRange, t]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const kpis = data?.kpis || {};
    const comparison = data?.comparison || {};
    const language = i18n.language;
    const formatRange = (range) => (range
        ? t('executiveDashboard.kpi.periodRange', {
            start: formatDate(range.startDate, language),
            end: formatDate(range.endDate, language)
        })
        : '');
    const periodCaption = formatRange(data?.period);
    const previousRange = formatRange(data?.previousPeriod);
    const trendFooter = (current, previous, options) => (data?.previousPeriod ? (
        <TrendLine trend={computeTrend(current, previous, options)} previousRange={previousRange} language={language} t={t} />
    ) : null);
    // The API labels months in English ("Dec 26"); show them in the active language
    const localizeMonths = (rows) => rows.map(row => ({ ...row, month: formatMonthLabel(row.month, i18n.language) }));
    const monthlyRevenue = localizeMonths(data?.charts?.monthlyRevenue || []);
    const patientGrowth = localizeMonths(data?.charts?.patientGrowth || []);
    const statusTotal = (data?.charts?.statusBreakdown || []).reduce((sum, item) => sum + (Number(item.count) || 0), 0);
    const statusBreakdown = (data?.charts?.statusBreakdown || []).map(item => ({
        ...item,
        label: t(`executiveDashboard.appointmentStatus.${item.status}`, { defaultValue: item.status }),
        share: statusTotal ? `${Math.round((Number(item.count) / statusTotal) * 100)}%` : '0%'
    }));
    const noData = t('executiveDashboard.noData');
    const loadingLabel = (item) => t('executiveDashboard.loading', { item });
    const tableCaption = (chartKey) => t('executiveDashboard.charts.dataTable', { chart: t(`executiveDashboard.charts.${chartKey}`) });

    return (
        <DashboardLayout title={t('executiveDashboard.title')}>
            <div className="flex flex-col h-full">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-semibold leading-[1.4] text-brand-dark flex items-center gap-3">
                            <BarChart3 className="text-brand" aria-hidden="true" />
                            {t('executiveDashboard.title')}
                        </h1>
                        <p className="text-body mt-1">{t('executiveDashboard.subtitle')}</p>
                    </div>
                    <div className="flex flex-wrap items-end gap-3">
                        <div>
                            <label htmlFor="analytics-range" className={LABEL}>{t('executiveDashboard.dateRange.label')}</label>
                            <select id="analytics-range" value={dateRange} onChange={(e) => setDateRange(e.target.value)} className={INPUT}>
                                <option value="thisMonth">{t('executiveDashboard.dateRange.thisMonth')}</option>
                                <option value="3months">{t('executiveDashboard.dateRange.last3Months')}</option>
                                <option value="6months">{t('executiveDashboard.dateRange.last6Months')}</option>
                                <option value="thisYear">{t('executiveDashboard.dateRange.thisYear')}</option>
                            </select>
                        </div>
                        <button
                            type="button"
                            onClick={fetchData}
                            disabled={loading}
                            className={`${ICON_BUTTON} border border-brand-light`}
                            aria-label={t('executiveDashboard.refresh')}
                            title={t('executiveDashboard.refresh')}
                        >
                            <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                        </button>
                        <Link to="/dashboard/reports" className={BUTTON_PRIMARY}>
                            <FileText size={18} aria-hidden="true" />
                            {t('executiveDashboard.reports')}
                        </Link>
                    </div>
                </div>

                {loadError ? (
                    <ErrorNotice error={loadError} onRetry={fetchData} />
                ) : (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                            <KPICard
                                title={t('executiveDashboard.kpi.revenue')}
                                loadingLabel={loadingLabel(t('executiveDashboard.kpi.revenue'))}
                                caption={periodCaption}
                                value={formatTHB(kpis.totalRevenue)}
                                icon={<DollarSign className="h-5 w-5 text-brand" aria-hidden="true" />}
                                loading={loading}
                                footer={trendFooter(kpis.totalRevenue, comparison.totalRevenue)}
                            />
                            <KPICard
                                title={t('executiveDashboard.kpi.activePatients')}
                                loadingLabel={loadingLabel(t('executiveDashboard.kpi.activePatients'))}
                                caption={t('executiveDashboard.kpi.asOfToday')}
                                value={formatCount(kpis.activePatients, i18n.language)}
                                icon={<Users className="h-5 w-5 text-brand" aria-hidden="true" />}
                                loading={loading}
                            />
                            <KPICard
                                title={t('executiveDashboard.kpi.appointments')}
                                loadingLabel={loadingLabel(t('executiveDashboard.kpi.appointments'))}
                                caption={periodCaption}
                                value={formatCount(kpis.appointments, i18n.language)}
                                icon={<Calendar className="h-5 w-5 text-brand" aria-hidden="true" />}
                                loading={loading}
                                footer={trendFooter(kpis.appointments, comparison.appointments)}
                            />
                            <KPICard
                                title={t('executiveDashboard.kpi.fillRate')}
                                loadingLabel={loadingLabel(t('executiveDashboard.kpi.fillRate'))}
                                caption={periodCaption}
                                value={`${kpis.fillRate ?? 0}%`}
                                icon={<TrendingUp className="h-5 w-5 text-brand" aria-hidden="true" />}
                                loading={loading}
                                footer={trendFooter(kpis.fillRate, comparison.fillRate, { points: true })}
                            />
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <ChartCard
                                title={t('executiveDashboard.charts.monthlyRevenue')}
                                loading={loading}
                                loadingLabel={loadingLabel(t('executiveDashboard.charts.monthlyRevenue'))}
                                isEmpty={monthlyRevenue.every(row => !row.revenue)}
                                emptyText={noData}
                                dataTable={{
                                    caption: tableCaption('monthlyRevenue'),
                                    headers: [t('executiveDashboard.charts.monthColumn'), t('executiveDashboard.charts.revenueSeries')],
                                    rows: monthlyRevenue.map(row => [row.month, formatTHB(row.revenue)])
                                }}
                            >
                                <ResponsiveContainer width="100%" height={280}>
                                    <LineChart data={monthlyRevenue}>
                                        <XAxis dataKey="month" {...AXIS_PROPS} />
                                        <YAxis {...AXIS_PROPS} tickFormatter={formatAxisBaht} />
                                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => [formatTHB(value), t('executiveDashboard.charts.revenueSeries')]} />
                                        <Line
                                            type="monotone"
                                            dataKey="revenue"
                                            stroke={brand.DEFAULT}
                                            strokeWidth={3}
                                            dot={{ fill: brand.DEFAULT, r: 4 }}
                                            activeDot={{ r: 6 }}
                                        />
                                    </LineChart>
                                </ResponsiveContainer>
                            </ChartCard>

                            <ChartCard
                                title={t('executiveDashboard.charts.newPatients')}
                                loading={loading}
                                loadingLabel={loadingLabel(t('executiveDashboard.charts.newPatients'))}
                                isEmpty={patientGrowth.every(row => !row.count)}
                                emptyText={noData}
                                dataTable={{
                                    caption: tableCaption('newPatients'),
                                    headers: [t('executiveDashboard.charts.monthColumn'), t('executiveDashboard.charts.newPatientsSeries')],
                                    rows: patientGrowth.map(row => [row.month, formatCount(row.count, i18n.language)])
                                }}
                            >
                                <ResponsiveContainer width="100%" height={280}>
                                    <BarChart data={patientGrowth}>
                                        <XAxis dataKey="month" {...AXIS_PROPS} />
                                        <YAxis {...AXIS_PROPS} allowDecimals={false} />
                                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => [formatCount(value, i18n.language), t('executiveDashboard.charts.newPatientsSeries')]} />
                                        <Bar dataKey="count" fill={brand.dark} radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </ChartCard>

                            <ChartCard
                                title={t('executiveDashboard.charts.appointmentStatus')}
                                loading={loading}
                                loadingLabel={loadingLabel(t('executiveDashboard.charts.appointmentStatus'))}
                                isEmpty={statusBreakdown.length === 0}
                                emptyText={noData}
                                className="lg:col-span-2"
                                dataTable={{
                                    caption: tableCaption('appointmentStatus'),
                                    headers: [
                                        t('executiveDashboard.charts.statusColumn'),
                                        t('executiveDashboard.charts.countColumn'),
                                        t('executiveDashboard.charts.shareColumn')
                                    ],
                                    rows: statusBreakdown.map(item => [item.label, formatCount(item.count, i18n.language), item.share])
                                }}
                            >
                                <div className="flex flex-col md:flex-row items-center justify-center gap-8">
                                    <ResponsiveContainer width="100%" height={280} className="max-w-md">
                                        <PieChart>
                                            <Pie
                                                data={statusBreakdown}
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={60}
                                                outerRadius={100}
                                                paddingAngle={2}
                                                dataKey="count"
                                                nameKey="label"
                                                stroke={white}
                                            >
                                                {statusBreakdown.map((entry) => {
                                                    const { fill, stroke } = STATUS_FILLS[entry.status] || DEFAULT_FILL;
                                                    return <Cell key={entry.status} fill={fill} stroke={stroke || white} />;
                                                })}
                                            </Pie>
                                            <Tooltip contentStyle={TOOLTIP_STYLE} />
                                        </PieChart>
                                    </ResponsiveContainer>

                                    {/* Direct labels with count and share, so no status is told apart by colour alone. */}
                                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                                        {statusBreakdown.map((item) => {
                                            const swatch = STATUS_FILLS[item.status] || DEFAULT_FILL;
                                            return (
                                                <li key={item.status} className="flex items-center gap-2">
                                                    <svg width="16" height="16" className="shrink-0" aria-hidden="true">
                                                        <circle cx="8" cy="8" r="7" fill={swatch.fill} stroke={swatch.stroke || swatch.fill} />
                                                    </svg>
                                                    <span className="text-sm text-body">
                                                        {item.label}: <span className="font-medium tabular-nums">{formatCount(item.count, i18n.language)}</span>
                                                        <span className="text-brand-dark tabular-nums"> ({item.share})</span>
                                                    </span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            </ChartCard>
                        </div>
                    </>
                )}
            </div>
        </DashboardLayout>
    );
};

export default AnalyticsDashboard;
