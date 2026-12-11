import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
    Calendar, Clock, User, Phone, Stethoscope, ChevronLeft, ChevronRight,
    CalendarDays, Loader2, CalendarCheck, FileText
} from 'lucide-react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import DashboardLayout from '../components/DashboardLayout';
import StatusBadge from '../components/StatusBadge';
import ErrorNotice from '../components/ui/ErrorNotice';
import LiveNotice from '../components/LiveNotice';
import VisitStepButton from '../components/VisitActions';
import useNotice from '../utils/useNotice';
import { useVisitStatus, visitDoneKey } from '../utils/visitFlow';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, ICON_BUTTON } from '../components/ui/styles';
import { getCalendarAppointments } from '../services/api';
import useSession from '../utils/useSession';
import { clinicNow, toLocalDateString, todayLocal } from '../utils/date';
import { formatDate, personName, toTime24h } from '../components/clinical/format';
import { CALENDAR_THEME_CLASSES } from '../components/clinical/appointments';
import useBookableServices from '../utils/useBookableServices';
import { appointmentEventClasses, getStatusDefinition } from '../components/clinical/status';

const TREATABLE_STATUSES = ['confirmed', 'in-progress'];
// Visits whose chart is worth opening from the list (a finished visit can still get notes added)
const CHART_STATUSES = ['confirmed', 'in-progress', 'completed'];

const appointmentStatusLabel = (status, t) => {
    const key = getStatusDefinition('appointment', status).labelKey;
    return key ? t(key) : status;
};

const startOfWeek = (date) => {
    const start = new Date(date);
    start.setDate(start.getDate() - start.getDay());
    return start;
};

const addDays = (date, days) => {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
};

const listRange = (viewMode, selectedDate) => {
    if (viewMode === 'day') {
        const day = toLocalDateString(selectedDate);
        return { start: day, end: day };
    }
    const start = startOfWeek(selectedDate);
    return { start: toLocalDateString(start), end: toLocalDateString(addDays(start, 6)) };
};

const byDateAndTime = (a, b) =>
    a.appointmentDate.localeCompare(b.appointmentDate) || a.startTime.localeCompare(b.startTime);

const DentistAppointmentsPage = () => {
    const { t, i18n } = useTranslation();
    const { labelFor: labelForService } = useBookableServices();
    const navigate = useNavigate();
    const user = useSession();
    const dentistId = user?.id;

    const [appointments, setAppointments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [selectedDate, setSelectedDate] = useState(() => clinicNow());
    const [viewMode, setViewMode] = useState('day');
    const [calendarRange, setCalendarRange] = useState(null);
    const { notice, show: showNotice, clear: clearNotice } = useNotice();
    const { setStatus, pendingId, error: visitError, clearError: clearVisitError } = useVisitStatus();

    const range = useMemo(
        () => (viewMode === 'calendar' ? calendarRange : listRange(viewMode, selectedDate)),
        [viewMode, calendarRange, selectedDate]
    );
    const rangeStart = range?.start;
    const rangeEnd = range?.end;

    const loadAppointments = useCallback(async () => {
        if (!dentistId || !rangeStart || !rangeEnd) return;
        setLoading(true);
        setLoadError(null);
        try {
            const response = await getCalendarAppointments({ start: rangeStart, end: rangeEnd, dentistId });
            setAppointments([...(response?.data || [])].sort(byDateAndTime));
        } catch (error) {
            setLoadError(error);
        } finally {
            setLoading(false);
        }
    }, [dentistId, rangeStart, rangeEnd]);

    useEffect(() => {
        loadAppointments();
    }, [loadAppointments]);

    const step = viewMode === 'day' ? 1 : 7;
    const goToday = () => setSelectedDate(clinicNow());
    const goPrevious = () => setSelectedDate((date) => addDays(date, -step));
    const goNext = () => setSelectedDate((date) => addDays(date, step));

    const rangeLabel = viewMode === 'day'
        ? formatDate(rangeStart, i18n.language, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
        : `${formatDate(rangeStart, i18n.language, { month: 'short', day: 'numeric' })} – ${formatDate(rangeEnd, i18n.language)}`;

    const openChart = (appointment) => {
        navigate('/dashboard/treatments', { state: { patientHN: appointment.patient?.hn || appointment.patientHN } });
    };

    // One click per step: check in, start (then the chart opens), complete
    const advanceVisit = async (appointment, status) => {
        clearNotice();
        const updated = await setStatus(appointment, status);
        if (!updated) return;
        if (status === 'in-progress') {
            openChart(appointment);
            return;
        }
        setAppointments((current) => current.map((item) => (item.id === appointment.id ? { ...item, status: updated.status } : item)));
        showNotice(t(visitDoneKey(status), { name: personName(appointment.patient) || t('dentistAppointments.unknownPatient') }));
    };

    const serviceLabel = (appointment) => labelForService(appointment.serviceType) || '-';

    const handleCalendarDates = useCallback((dateInfo) => {
        const lastDay = addDays(dateInfo.end, -1);
        const next = { start: toLocalDateString(dateInfo.start), end: toLocalDateString(lastDay) };
        setCalendarRange((current) => (current && current.start === next.start && current.end === next.end ? current : next));
    }, []);

    const calendarEvents = useMemo(() => appointments.map((appointment) => ({
        id: appointment.id,
        // Status as text too: the event colour alone does not convey it
        title: `${personName(appointment.patient) || t('dentistAppointments.unknownPatient')} · ${appointmentStatusLabel(appointment.status, t)}`,
        start: `${appointment.appointmentDate}T${toTime24h(appointment.startTime)}`,
        end: `${appointment.appointmentDate}T${toTime24h(appointment.endTime)}`,
        classNames: appointmentEventClasses(appointment.status),
        extendedProps: { appointment },
    })), [appointments, t]);

    const groupedAppointments = useMemo(() => appointments.reduce((groups, appointment) => {
        (groups[appointment.appointmentDate] ||= []).push(appointment);
        return groups;
    }, {}), [appointments]);

    const viewButton = (mode, label, icon = null) => (
        <button
            type="button"
            onClick={() => setViewMode(mode)}
            aria-pressed={viewMode === mode}
            className={`flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${viewMode === mode ? 'bg-brand text-white' : 'text-brand-dark hover:bg-brand-light'}`}
        >
            {icon}
            {label}
        </button>
    );

    const visitActions = (appointment) => {
        const name = personName(appointment.patient) || t('dentistAppointments.unknownPatient');
        return (
            <>
                <VisitStepButton
                    appointment={appointment}
                    onAdvance={advanceVisit}
                    pending={pendingId === appointment.id}
                    disabled={Boolean(pendingId)}
                    className={appointment.status === 'in-progress' ? BUTTON_SECONDARY : BUTTON_PRIMARY}
                />
                {CHART_STATUSES.includes(appointment.status) && (
                    <button
                        type="button"
                        onClick={() => openChart(appointment)}
                        className={appointment.status === 'in-progress' ? BUTTON_PRIMARY : BUTTON_SECONDARY}
                        aria-label={t('clinicalFlow.visit.openChartLabel', { name })}
                    >
                        <FileText className="h-4 w-4" aria-hidden="true" />
                        {t('clinicalFlow.visit.openChart')}
                    </button>
                )}
            </>
        );
    };

    const renderDayView = () => (
        <ul className="space-y-4">
            {appointments.map((appointment) => {
                const phone = appointment.patient?.phone;
                return (
                    <li key={appointment.id} className={`${CARD} overflow-hidden`}>
                        <div className="flex flex-col lg:flex-row">
                            <div className="flex items-center justify-center gap-3 bg-brand-light p-4 text-brand-dark lg:w-40 lg:flex-col lg:gap-1">
                                <Clock className="h-6 w-6 text-brand" aria-hidden="true" />
                                <span className="text-2xl font-medium tracking-tight">{toTime24h(appointment.startTime)}</span>
                                <span className="text-sm">– {toTime24h(appointment.endTime)}</span>
                            </div>
                            <div className="flex flex-1 flex-col gap-4 p-5 lg:flex-row lg:items-start lg:justify-between">
                                <div className="flex-1">
                                    <div className="mb-3 flex items-center gap-3">
                                        <span className="rounded-lg bg-brand-light p-2 text-brand" aria-hidden="true">
                                            <User className="h-5 w-5" />
                                        </span>
                                        <div>
                                            <h3 className="text-lg font-medium text-brand-dark">
                                                {personName(appointment.patient) || t('dentistAppointments.unknownPatient')}
                                            </h3>
                                            <span className="tabular-nums text-sm text-body">HN: {appointment.patient?.hn || '-'}</span>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-1 gap-3 text-sm text-body sm:grid-cols-2">
                                        <span className="flex items-center gap-2">
                                            <Phone className="h-4 w-4 text-brand" aria-hidden="true" />
                                            {phone || '-'}
                                        </span>
                                        <span className="flex items-center gap-2">
                                            <Stethoscope className="h-4 w-4 text-brand" aria-hidden="true" />
                                            {serviceLabel(appointment)}
                                        </span>
                                    </div>
                                    {appointment.notes && (
                                        <p className="mt-3 rounded-lg border border-brand-light bg-brand-light/30 p-3 text-sm text-body">
                                            <strong className="font-medium text-brand-dark">{t('dentistAppointments.notes')}:</strong> {appointment.notes}
                                        </p>
                                    )}
                                </div>
                                <div className="flex flex-col items-start gap-3 lg:items-end">
                                    <StatusBadge status={appointment.status} type="appointment" />
                                    <div className="flex flex-wrap gap-2 lg:justify-end">
                                        {visitActions(appointment)}
                                        {phone && (
                                            <a href={`tel:${phone}`} className={BUTTON_SECONDARY}>
                                                <Phone className="h-4 w-4" aria-hidden="true" />
                                                {t('dentistAppointments.call')}
                                            </a>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </li>
                );
            })}
        </ul>
    );

    const renderWeekView = () => (
        <div className="space-y-6">
            {Object.entries(groupedAppointments).map(([date, dayAppointments]) => {
                const isToday = date === todayLocal();
                return (
                    <section key={date} aria-label={formatDate(date, i18n.language, { weekday: 'long', month: 'long', day: 'numeric' })}>
                        <div className={`mb-3 flex items-center gap-3 rounded-xl border px-4 py-3 ${isToday ? 'border-brand bg-brand-light' : 'border-brand-light bg-white'}`}>
                            <CalendarDays className="h-5 w-5 text-brand" aria-hidden="true" />
                            <span className="font-medium text-brand-dark">
                                {formatDate(date, i18n.language, { weekday: 'long', month: 'long', day: 'numeric' })}
                            </span>
                            {isToday && (
                                <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-medium text-white">
                                    {t('dentistAppointments.today')}
                                </span>
                            )}
                            <span className="ml-auto text-sm text-body">
                                {t('dentistAppointments.appointmentCount', { count: dayAppointments.length })}
                            </span>
                        </div>
                        <ul className="space-y-3 sm:pl-4">
                            {dayAppointments.map((appointment) => (
                                <li key={appointment.id} className={`${CARD} flex flex-col gap-4 p-4 sm:flex-row sm:items-center`}>
                                    <span className="flex items-center gap-2 font-medium text-brand-dark sm:w-28">
                                        <Clock className="h-4 w-4 text-brand" aria-hidden="true" />
                                        {toTime24h(appointment.startTime)}
                                    </span>
                                    <div className="flex-1">
                                        <p className="font-medium text-brand-dark">
                                            {personName(appointment.patient) || t('dentistAppointments.unknownPatient')}
                                        </p>
                                        <p className="text-sm text-body">{serviceLabel(appointment)}</p>
                                    </div>
                                    <StatusBadge status={appointment.status} type="appointment" />
                                    <div className="flex flex-wrap gap-2">{visitActions(appointment)}</div>
                                </li>
                            ))}
                        </ul>
                    </section>
                );
            })}
        </div>
    );

    const renderCalendarView = () => (
        <div className={`${CARD} p-3 sm:p-6 ${CALENDAR_THEME_CLASSES}`}>
            <FullCalendar
                plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                initialView="dayGridMonth"
                headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' }}
                buttonText={{
                    today: t('dentistAppointments.today'),
                    month: t('dentistAppointments.viewMonth'),
                    week: t('dentistAppointments.viewWeek'),
                    day: t('dentistAppointments.viewDay'),
                }}
                slotMinTime="08:00:00"
                slotMaxTime="21:00:00"
                allDaySlot={false}
                height="auto"
                datesSet={handleCalendarDates}
                events={calendarEvents}
                eventClick={(info) => {
                    const { appointment } = info.event.extendedProps;
                    if (TREATABLE_STATUSES.includes(appointment.status)) openChart(appointment);
                }}
                locale={i18n.language}
                nowIndicator
                now={clinicNow}
            />
        </div>
    );

    const isListView = viewMode !== 'calendar';

    let content;
    if (!isListView) {
        content = renderCalendarView();
    } else if (loading) {
        content = (
            <div className="flex items-center justify-center py-20" role="status">
                <Loader2 className="h-10 w-10 animate-spin text-brand" aria-hidden="true" />
                <span className="sr-only">{t('dentistAppointments.loading')}</span>
            </div>
        );
    } else if (loadError) {
        content = null;
    } else if (appointments.length === 0) {
        content = (
            <div className={`${CARD} p-12 text-center`}>
                <span className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-brand-light" aria-hidden="true">
                    <Calendar className="h-10 w-10 text-brand" />
                </span>
                <h2 className="mb-2 text-lg font-semibold leading-[1.4] text-brand-dark">{t('dentistAppointments.noAppointments')}</h2>
                <p className="text-body">
                    {viewMode === 'day' ? t('dentistAppointments.noAppointmentsDay') : t('dentistAppointments.noAppointmentsWeek')}
                </p>
            </div>
        );
    } else {
        content = viewMode === 'day' ? renderDayView() : renderWeekView();
    }

    return (
        <DashboardLayout title={t('dentistAppointments.title')}>
            <div className="mb-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <h1 className="flex items-center gap-3 text-2xl font-semibold leading-[1.4] text-brand-dark sm:text-3xl">
                            <span className="rounded-xl bg-brand-light p-2.5 text-brand" aria-hidden="true">
                                <CalendarDays className="h-6 w-6" />
                            </span>
                            {t('dentistAppointments.header')}
                        </h1>
                        <p className="mt-1 text-body">{t('dentistAppointments.subtitle')}</p>
                    </div>
                    <div className="flex w-fit rounded-xl border border-brand-light bg-white p-1" role="group" aria-label={t('dentistAppointments.viewModes')}>
                        {viewButton('day', t('dentistAppointments.viewDay'))}
                        {viewButton('week', t('dentistAppointments.viewWeek'))}
                        {viewButton('calendar', t('dentistAppointments.viewCalendar'), <CalendarCheck size={16} aria-hidden="true" />)}
                    </div>
                </div>

                {isListView && (
                    <div className={`${CARD} mt-6 flex flex-col items-start justify-between gap-4 p-4 sm:flex-row sm:items-center`}>
                        <div className="flex items-center gap-2">
                            <button type="button" onClick={goPrevious} className={ICON_BUTTON} aria-label={t(viewMode === 'day' ? 'dentistAppointments.previousDay' : 'dentistAppointments.previousWeek')}>
                                <ChevronLeft size={20} aria-hidden="true" />
                            </button>
                            <button type="button" onClick={goToday} className={BUTTON_SECONDARY}>
                                {t('dentistAppointments.today')}
                            </button>
                            <button type="button" onClick={goNext} className={ICON_BUTTON} aria-label={t(viewMode === 'day' ? 'dentistAppointments.nextDay' : 'dentistAppointments.nextWeek')}>
                                <ChevronRight size={20} aria-hidden="true" />
                            </button>
                        </div>
                        <p className="flex items-center gap-2 text-lg font-medium text-brand-dark" aria-live="polite">
                            <Calendar className="h-5 w-5 text-brand" aria-hidden="true" />
                            {rangeLabel}
                        </p>
                        <p className="rounded-lg border border-brand-light px-4 py-2 text-sm font-medium text-body">
                            {t('dentistAppointments.totalAppointments')}:
                            <span className="ml-1 font-medium text-brand">{appointments.length}</span>
                        </p>
                    </div>
                )}
            </div>

            <LiveNotice notice={notice} onDismiss={clearNotice} />
            <ErrorNotice error={visitError} title={t('clinicalFlow.visit.updateFailed')} onDismiss={clearVisitError} />
            <ErrorNotice error={loadError} title={t('dentistAppointments.loadFailed')} onRetry={loadAppointments} />
            {content}
        </DashboardLayout>
    );
};

export default DentistAppointmentsPage;
