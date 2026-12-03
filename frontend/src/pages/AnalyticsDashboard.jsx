import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
    DollarSign, Users, Calendar, TrendingUp, RefreshCw, BarChart3, FileText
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
import tailwindConfig from '../../tailwind.config.js';

// Chart colours come from the Tailwind brand tokens so the charts can never drift off-palette.
const { brand, white } = tailwindConfig.theme.extend.colors;

const STATUS_FILLS = {
    scheduled: { fill: brand.light },
    confirmed: { fill: brand.light },
    'in-progress': { fill: brand.DEFAULT },
    completed: { fill: brand.DEFAULT },
    cancelled: { fill: brand.dark },
    'no-show': { fill: brand.dark, fillOpacity: 0.5 }
};
const DEFAULT_FILL = { fill: brand.light };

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

const KPICard = ({ title, value, icon, loading }) => (
    <div className={`${CARD} p-6`}>
        {loading ? (
            <div className="animate-pulse" aria-hidden="true">
                <div className="h-4 bg-brand-light rounded w-1/2 mb-3"></div>
                <div className="h-8 bg-brand-light rounded w-3/4"></div>
            </div>
        ) : (
            <>
                <div className="flex items-center gap-3 mb-2">
                    <div className="bg-brand-light p-2 rounded-lg">{icon}</div>
                    <span className="text-body text-sm font-semibold">{title}</span>
                </div>
                <p className="text-3xl font-bold text-brand-dark">{value}</p>
            </>
        )}
    </div>
);

const ChartCard = ({ title, loading, isEmpty, emptyText, className = '', children }) => (
    <section className={`${CARD} p-6 ${className}`}>
        <h2 className="text-lg font-semibold text-brand-dark mb-4">{title}</h2>
        {loading ? (
            <div className="animate-pulse bg-brand-light/50 rounded-lg h-64 w-full" aria-hidden="true"></div>
        ) : isEmpty ? (
            <p className="h-64 flex items-center justify-center text-body">{emptyText}</p>
        ) : children}
    </section>
);

const AnalyticsDashboard = () => {
    const { t } = useTranslation();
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
    const monthlyRevenue = data?.charts?.monthlyRevenue || [];
    const patientGrowth = data?.charts?.patientGrowth || [];
    const statusBreakdown = (data?.charts?.statusBreakdown || []).map(item => ({
        ...item,
        label: t(`executiveDashboard.appointmentStatus.${item.status}`, { defaultValue: item.status })
    }));
    const noData = t('executiveDashboard.noData');

    return (
        <DashboardLayout title={t('executiveDashboard.title')}>
            <div className="flex flex-col h-full">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
                    <div>
                        <h1 className="text-3xl font-bold text-brand-dark flex items-center gap-3">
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
                                value={formatTHB(kpis.totalRevenue)}
                                icon={<DollarSign className="h-5 w-5 text-brand" aria-hidden="true" />}
                                loading={loading}
                            />
                            <KPICard
                                title={t('executiveDashboard.kpi.activePatients')}
                                value={(kpis.activePatients ?? 0).toLocaleString()}
                                icon={<Users className="h-5 w-5 text-brand" aria-hidden="true" />}
                                loading={loading}
                            />
                            <KPICard
                                title={t('executiveDashboard.kpi.appointments')}
                                value={(kpis.appointmentsThisMonth ?? 0).toLocaleString()}
                                icon={<Calendar className="h-5 w-5 text-brand" aria-hidden="true" />}
                                loading={loading}
                            />
                            <KPICard
                                title={t('executiveDashboard.kpi.fillRate')}
                                value={`${kpis.fillRate ?? 0}%`}
                                icon={<TrendingUp className="h-5 w-5 text-brand" aria-hidden="true" />}
                                loading={loading}
                            />
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <ChartCard title={t('executiveDashboard.charts.monthlyRevenue')} loading={loading} isEmpty={monthlyRevenue.length === 0} emptyText={noData}>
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

                            <ChartCard title={t('executiveDashboard.charts.newPatients')} loading={loading} isEmpty={patientGrowth.length === 0} emptyText={noData}>
                                <ResponsiveContainer width="100%" height={280}>
                                    <BarChart data={patientGrowth}>
                                        <XAxis dataKey="month" {...AXIS_PROPS} />
                                        <YAxis {...AXIS_PROPS} allowDecimals={false} />
                                        <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value) => [value, t('executiveDashboard.charts.newPatientsSeries')]} />
                                        <Bar dataKey="count" fill={brand.dark} radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </ChartCard>

                            <ChartCard
                                title={t('executiveDashboard.charts.appointmentStatus')}
                                loading={loading}
                                isEmpty={statusBreakdown.length === 0}
                                emptyText={noData}
                                className="lg:col-span-2"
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
                                                {statusBreakdown.map((entry) => (
                                                    <Cell key={entry.status} {...(STATUS_FILLS[entry.status] || DEFAULT_FILL)} />
                                                ))}
                                            </Pie>
                                            <Tooltip contentStyle={TOOLTIP_STYLE} />
                                        </PieChart>
                                    </ResponsiveContainer>

                                    <ul className="flex flex-wrap justify-center gap-4">
                                        {statusBreakdown.map((item) => {
                                            const swatch = STATUS_FILLS[item.status] || DEFAULT_FILL;
                                            return (
                                                <li key={item.status} className="flex items-center gap-2">
                                                    <svg width="16" height="16" aria-hidden="true">
                                                        <circle cx="8" cy="8" r="7" fill={swatch.fill} fillOpacity={swatch.fillOpacity ?? 1} stroke={brand.light} />
                                                    </svg>
                                                    <span className="text-sm text-body">
                                                        {item.label}: <span className="font-semibold">{item.count}</span>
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
