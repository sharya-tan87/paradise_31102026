import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import { useTranslation } from 'react-i18next';
import { Plus, Filter, Calendar as CalendarIcon, Loader2 } from 'lucide-react';
import DashboardLayout from '../components/DashboardLayout';
import AppointmentFormModal from '../components/AppointmentFormModal';
import ErrorNotice from '../components/ui/ErrorNotice';
import LiveNotice from '../components/LiveNotice';
import useNotice from '../utils/useNotice';
import { BUTTON_PRIMARY, INPUT } from '../components/ui/styles';
import {
    getCalendarAppointments, createAppointment, updateAppointment, deleteAppointment, getDentists
} from '../services/api';
import useSession from '../utils/useSession';
import { clinicNow, toLocalDateString, todayLocal } from '../utils/date';
import { addMinutesToTime, formatDate, personName, toTime24h } from '../components/clinical/format';
import {
    CALENDAR_THEME_CLASSES, CLINIC_CLOSE, CLINIC_OPEN, DEFAULT_APPOINTMENT_MINUTES
} from '../components/clinical/appointments';
import { APPOINTMENT_STATUSES, appointmentEventClasses, getStatusDefinition } from '../components/clinical/status';
import businessConfig from '../config/business';
import useBookableServices from '../utils/useBookableServices';

const OPEN_DAYS = [0, 1, 2, 3, 4, 5, 6].filter((day) => !businessConfig.businessHours.closedDays.includes(day));

const toLocalTime = (date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

// Phones get one day at a time; a week of time columns is unreadable below md (768px)
const WIDE_QUERY = '(min-width: 768px)';
const isWideScreen = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(WIDE_QUERY).matches
    : true);

// FullCalendar's range end is exclusive; the API expects an inclusive end date
const toInclusiveRange = ({ start, end }) => {
    const lastDay = new Date(end);
    lastDay.setDate(lastDay.getDate() - 1);
    return { start: toLocalDateString(start), end: toLocalDateString(lastDay) };
};

const CalendarPage = () => {
    const { t, i18n } = useTranslation();
    const { labelFor: serviceLabel } = useBookableServices();
    const user = useSession();
    const location = useLocation();
    const navigate = useNavigate();
    const { notice, show: showNotice, clear: clearNotice } = useNotice();
    const [initialView] = useState(() => (isWideScreen() ? 'timeGridWeek' : 'timeGridDay'));

    const statusLabel = useCallback((status) => {
        const key = getStatusDefinition('appointment', status).labelKey;
        return key ? t(key) : status;
    }, [t]);

    const [appointments, setAppointments] = useState([]);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState(null);
    const [actionError, setActionError] = useState(null);
    const [range, setRange] = useState(null);

    const [dentists, setDentists] = useState([]);
    const [dentistsError, setDentistsError] = useState(null);
    const [selectedDentist, setSelectedDentist] = useState('');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [modalData, setModalData] = useState(null);
    const [isEditMode, setIsEditMode] = useState(false);

    const loadDentists = useCallback(async () => {
        setDentistsError(null);
        try {
            const response = await getDentists();
            setDentists(response?.data || []);
        } catch (error) {
            setDentistsError(error);
        }
    }, []);

    useEffect(() => {
        loadDentists();
    }, [loadDentists]);

    const loadAppointments = useCallback(async () => {
        if (!range) return;
        setLoading(true);
        setLoadError(null);
        try {
            const params = { ...range };
            if (selectedDentist) params.dentistId = selectedDentist;
            const response = await getCalendarAppointments(params);
            setAppointments(response?.data || []);
        } catch (error) {
            setLoadError(error);
        } finally {
            setLoading(false);
        }
    }, [range, selectedDentist]);

    useEffect(() => {
        loadAppointments();
    }, [loadAppointments]);

    const events = useMemo(() => appointments.map((appointment) => {
        // The status is part of the text: colour alone does not convey it
        const parts = [
            personName(appointment.patient) || t('calendarPage.unknownPatient'),
            statusLabel(appointment.status),
            serviceLabel(appointment.serviceType),
            personName(appointment.dentist) && `(${personName(appointment.dentist)})`,
        ].filter(Boolean);
        return {
            id: appointment.id,
            title: parts.join(' · '),
            start: `${appointment.appointmentDate}T${toTime24h(appointment.startTime)}`,
            end: `${appointment.appointmentDate}T${toTime24h(appointment.endTime)}`,
            classNames: appointmentEventClasses(appointment.status),
            extendedProps: { appointment },
        };
    }), [appointments, t, serviceLabel, statusLabel]);

    // Default 08:00-21:00 view, widened so an appointment outside it is never hidden.
    const slotRange = useMemo(() => {
        let minHour = 8;
        let maxHour = 21;
        appointments.forEach((appointment) => {
            const start = toTime24h(appointment.startTime);
            const end = toTime24h(appointment.endTime);
            if (start) minHour = Math.min(minHour, Number(start.slice(0, 2)));
            if (end) maxHour = Math.max(maxHour, Number(end.slice(0, 2)) + (end.slice(3) === '00' ? 0 : 1));
        });
        const pad = (hour) => `${String(Math.min(hour, 24)).padStart(2, '0')}:00:00`;
        return { min: pad(minHour), max: maxHour >= 24 ? '24:00:00' : pad(maxHour) };
    }, [appointments]);

    const handleDatesSet = useCallback((dateInfo) => {
        setRange((current) => {
            const next = toInclusiveRange(dateInfo);
            return current && current.start === next.start && current.end === next.end ? current : next;
        });
    }, []);

    const isOtherDentistsAppointment = (appointment) =>
        user?.role === 'dentist' && appointment.dentistId && appointment.dentistId !== user.id;

    const openCreate = useCallback((date, startTime, patient = null) => {
        setActionError(null);
        setModalData({
            appointmentDate: date,
            startTime,
            endTime: addMinutesToTime(startTime, DEFAULT_APPOINTMENT_MINUTES),
            status: 'scheduled',
            ...(patient ? { patient, patientHN: patient.hn } : {}),
        });
        setIsEditMode(false);
        setIsModalOpen(true);
    }, []);

    const handleDateClick = (arg) => {
        const startTime = arg.allDay ? CLINIC_OPEN : toLocalTime(arg.date);
        openCreate(toLocalDateString(arg.date), startTime);
    };

    const handleNewAppointment = useCallback((patient = null) => {
        const now = clinicNow();
        const nextHour = `${String(Math.min(now.getHours() + 1, 23)).padStart(2, '0')}:00`;
        const startTime = nextHour < CLINIC_OPEN || nextHour >= CLINIC_CLOSE ? CLINIC_OPEN : nextHour;
        openCreate(todayLocal(), startTime, patient);
    }, [openCreate]);

    // "New appointment" / "Book appointment" from the dashboard or a patient: { openCreate, patient? }.
    // The state is consumed so a reload or Back does not reopen the form.
    useEffect(() => {
        const { openCreate: requested, patient } = location.state || {};
        if (!requested) return;
        handleNewAppointment(patient?.hn ? patient : null);
        navigate(location.pathname, { replace: true, state: null });
    }, [location.state, location.pathname, navigate, handleNewAppointment]);

    const appointmentName = (appointment) => personName(appointment?.patient) || appointment?.patientHN || t('calendarPage.unknownPatient');

    const handleEventClick = (info) => {
        const { appointment } = info.event.extendedProps;
        if (isOtherDentistsAppointment(appointment)) {
            setActionError({ message: t('calendarPage.errors.cannotManageOtherDentist') });
            return;
        }
        setActionError(null);
        setModalData(appointment);
        setIsEditMode(true);
        setIsModalOpen(true);
    };

    const closeModal = () => setIsModalOpen(false);

    const handleFormSubmit = async (payload, patient) => {
        if (isEditMode) {
            const response = await updateAppointment(modalData.id, payload);
            showNotice(t('clinicalFlow.appointment.updated', { name: appointmentName(response?.data || modalData) }));
        } else {
            const response = await createAppointment(payload);
            const created = response?.data || payload;
            showNotice(t('clinicalFlow.appointment.created', {
                name: personName(created.patient) || personName(patient) || payload.patientHN,
                date: formatDate(payload.appointmentDate, i18n.language),
                time: payload.startTime,
            }));
        }
        setIsModalOpen(false);
        loadAppointments();
    };

    const handleDelete = async () => {
        await deleteAppointment(modalData.id);
        setIsModalOpen(false);
        showNotice(t('clinicalFlow.appointment.deleted'));
        loadAppointments();
    };

    // Drag (move) and resize send only the changed schedule fields; the notice offers Undo
    const handleEventChange = async ({ event, oldEvent, revert }) => {
        const { appointment } = event.extendedProps;
        if (isOtherDentistsAppointment(appointment)) {
            setActionError({ message: t('calendarPage.errors.cannotManageOtherDentist') });
            revert();
            return;
        }
        const startTime = toLocalTime(event.start);
        const endTime = event.end ? toLocalTime(event.end) : addMinutesToTime(startTime, DEFAULT_APPOINTMENT_MINUTES);
        setActionError(null);
        clearNotice();
        const appointmentDate = toLocalDateString(event.start);
        const previous = {
            appointmentDate: toLocalDateString(oldEvent.start),
            startTime: toLocalTime(oldEvent.start),
            endTime: oldEvent.end ? toLocalTime(oldEvent.end) : addMinutesToTime(toLocalTime(oldEvent.start), DEFAULT_APPOINTMENT_MINUTES),
        };
        try {
            await updateAppointment(appointment.id, { appointmentDate, startTime, endTime });
            loadAppointments();
            showNotice({
                message: t('clinicalFlow.appointment.moved', {
                    name: appointmentName(appointment),
                    date: formatDate(appointmentDate, i18n.language),
                    time: startTime,
                }),
                actions: [{
                    label: t('clinicalFlow.appointment.undo'),
                    onClick: async () => {
                        clearNotice();
                        try {
                            await updateAppointment(appointment.id, previous);
                            showNotice(t('clinicalFlow.appointment.undone'));
                        } catch (error) {
                            setActionError(error);
                        }
                        loadAppointments();
                    },
                }],
            }, 15000);
        } catch (error) {
            revert();
            setActionError(error);
        }
    };

    return (
        <DashboardLayout title={t('calendarPage.title')}>
            <div className="mb-6 flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="flex items-center gap-3 text-2xl font-semibold leading-[1.4] text-brand-dark sm:text-3xl">
                        <span className="rounded-lg bg-brand-light p-2 text-brand" aria-hidden="true">
                            <CalendarIcon size={24} />
                        </span>
                        {t('calendarPage.header')}
                    </h1>
                    <p className="mt-1 text-body">{t('calendarPage.subtitle')}</p>
                </div>

                <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
                    <div className="relative">
                        <label htmlFor="calendar-dentist-filter" className="sr-only">{t('calendarPage.filterLabel')}</label>
                        <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" aria-hidden="true" />
                        <select
                            id="calendar-dentist-filter"
                            value={selectedDentist}
                            onChange={(event) => setSelectedDentist(event.target.value)}
                            className={`${INPUT} pl-10 sm:w-56`}
                        >
                            <option value="">{t('calendarPage.filterDentist')}</option>
                            {dentists.map((dentist) => (
                                <option key={dentist.id} value={dentist.id}>{personName(dentist)}</option>
                            ))}
                        </select>
                    </div>
                    <button type="button" onClick={() => handleNewAppointment()} className={BUTTON_PRIMARY}>
                        <Plus size={20} aria-hidden="true" />
                        {t('calendarPage.newAppointment')}
                    </button>
                </div>
            </div>

            <ErrorNotice error={loadError} title={t('calendarPage.errors.loadFailed')} onRetry={loadAppointments} />
            <ErrorNotice error={dentistsError} title={t('calendarPage.errors.dentistsFailed')} onRetry={loadDentists} />
            <ErrorNotice error={actionError} onDismiss={() => setActionError(null)} />
            <LiveNotice notice={notice} onDismiss={clearNotice} />

            <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-body">
                <span id="calendar-legend-label" className="font-medium text-brand-dark">{t('clinicalFlow.appointment.legend')}:</span>
                <ul className="flex flex-wrap gap-x-4 gap-y-2" aria-labelledby="calendar-legend-label">
                    {APPOINTMENT_STATUSES.map((status) => (
                        <li key={status} className="flex items-center gap-2">
                            <span
                                className={`h-3.5 w-3.5 rounded-full border-2 border-[var(--fc-event-border-color)] bg-[var(--fc-event-bg-color)] ${appointmentEventClasses(status).join(' ')}`}
                                aria-hidden="true"
                            />
                            {statusLabel(status)}
                        </li>
                    ))}
                </ul>
            </div>

            <div className={`relative min-h-[600px] rounded-xl border border-brand-light bg-white p-3 shadow-soft sm:p-6 ${CALENDAR_THEME_CLASSES} [&_.fc-non-business]:!bg-brand-light/40`}>
                {loading && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-white/70" role="status">
                        <Loader2 className="h-10 w-10 animate-spin text-brand" aria-hidden="true" />
                        <span className="sr-only">{t('calendarPage.loading')}</span>
                    </div>
                )}

                <FullCalendar
                    plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                    initialView={initialView}
                    headerToolbar={{
                        left: 'prev,next today',
                        center: 'title',
                        right: initialView === 'timeGridDay' ? 'timeGridDay,dayGridMonth' : 'dayGridMonth,timeGridWeek,timeGridDay',
                    }}
                    buttonText={{
                        today: t('calendarPage.buttons.today'),
                        month: t('calendarPage.buttons.month'),
                        week: t('calendarPage.buttons.week'),
                        day: t('calendarPage.buttons.day'),
                    }}
                    locale={i18n.language}
                    slotMinTime={slotRange.min}
                    slotMaxTime={slotRange.max}
                    businessHours={{ daysOfWeek: OPEN_DAYS, startTime: CLINIC_OPEN, endTime: CLINIC_CLOSE }}
                    allDaySlot={false}
                    height="auto"
                    datesSet={handleDatesSet}
                    dateClick={handleDateClick}
                    eventClick={handleEventClick}
                    events={events}
                    eventDidMount={(info) => info.el.setAttribute('aria-label', info.event.title)}
                    nowIndicator
                    now={clinicNow}
                    editable
                    eventDurationEditable
                    eventStartEditable
                    snapDuration="00:15:00"
                    eventDrop={handleEventChange}
                    eventResize={handleEventChange}
                />
            </div>

            <AppointmentFormModal
                isOpen={isModalOpen}
                onClose={closeModal}
                onSubmit={handleFormSubmit}
                onDelete={isEditMode ? handleDelete : undefined}
                initialData={modalData}
                isEditMode={isEditMode}
                userRole={user?.role}
                currentUserId={user?.id}
            />
        </DashboardLayout>
    );
};

export default CalendarPage;
