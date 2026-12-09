const Joi = require('joi');
const { Op, fn, col } = require('sequelize');
const { Patient, Appointment, Payment } = require('../models');
const { toDetails, sendValidationError } = require('../utils/validation');
const { toBaht } = require('../utils/money');
const {
    nowInClinic, monthRange, monthKeysBetween, clinicUtcOffset, startOfClinicDay
} = require('../utils/clinicTime');
const { sendError } = require('../services/errors');

// Months before the current one that each dashboard range starts at ('thisYear' is handled apart).
const RANGE_MONTHS_BACK = { thisMonth: 0, '3months': 2, '6months': 5 };
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BOOKED_STATUSES = ['scheduled', 'confirmed', 'completed', 'in-progress'];
const WAITING_STATUSES = ['scheduled', 'confirmed'];

const dashboardQuerySchema = Joi.object({
    dateRange: Joi.string().valid('thisMonth', '3months', '6months', 'thisYear').default('6months')
});

/** Clinic-local date range of the dashboard filter, ending today. */
const dashboardPeriod = (dateRange, today) => {
    const startDate = dateRange === 'thisYear'
        ? `${today.slice(0, 4)}-01-01`
        : monthRange(today, -RANGE_MONTHS_BACK[dateRange]).start;
    return { startDate, endDate: today };
};

const DAY_MS = 24 * 60 * 60 * 1000;
const toUtcDate = (date) => new Date(`${date}T00:00:00Z`);
const addDays = (date, days) => new Date(toUtcDate(date).getTime() + days * DAY_MS).toISOString().slice(0, 10);

/**
 * The period of equal length (in days) that ends the day before `period` starts; KPI trends
 * compare against it. E.g. 1-6 Dec -> 25-30 Nov.
 */
const precedingPeriod = ({ startDate, endDate }) => {
    const days = Math.round((toUtcDate(endDate) - toUtcDate(startDate)) / DAY_MS) + 1;
    const previousEnd = addDays(startDate, -1);
    return { startDate: addDays(previousEnd, -(days - 1)), endDate: previousEnd, days };
};

const monthLabel = (monthKey) => {
    const [year, month] = monthKey.split('-');
    return `${MONTH_NAMES[Number(month) - 1]} ${year.slice(2)}`;
};

// Revenue is the payments received in the period (by payment date), the same basis as the reports.
const collectedRevenue = async (startDate, endDate) => {
    const { total } = await Payment.summarise(startDate, endDate);
    return toBaht(total);
};

/**
 * One chart point per calendar month of the period. Months without any rows are included with
 * `emptyValue`, so a quiet month shows as zero instead of silently disappearing from the axis.
 */
const fillMonths = ({ startDate, endDate }, rows, valueKey, emptyValue = 0) => {
    const byMonth = new Map(rows.map((row) => [row.month, row[valueKey]]));
    return monthKeysBetween(startDate, endDate).map((key) => ({
        month: monthLabel(key),
        [valueKey]: byMonth.has(key) ? byMonth.get(key) : emptyValue
    }));
};

const monthlyRevenue = async (period) => {
    const rows = await Payment.summariseByMonth(period.startDate, period.endDate);
    return fillMonths(period, rows.map((row) => ({ month: row.month, revenue: toBaht(row.total) })), 'revenue');
};

// created_at is stored in UTC; group it by the clinic-local month it falls in.
const patientGrowth = async (period) => {
    const { startDate } = period;
    const monthKey = fn('DATE_FORMAT', fn('CONVERT_TZ', col('created_at'), '+00:00', clinicUtcOffset()), '%Y-%m');
    const rows = await Patient.findAll({
        attributes: [[monthKey, 'month'], [fn('COUNT', col('id')), 'count']],
        where: { created_at: { [Op.gte]: startOfClinicDay(startDate) } },
        group: [monthKey],
        order: [[monthKey, 'ASC']],
        raw: true
    });
    return fillMonths(period, rows.map((row) => ({ month: row.month, count: Number(row.count) })), 'count');
};

const appointmentStats = async ({ startDate, endDate }) => {
    const rows = await Appointment.findAll({
        attributes: ['status', [fn('COUNT', col('id')), 'count']],
        where: {
            appointmentDate: { [Op.between]: [startDate, endDate] },
            active: true
        },
        group: ['status'],
        raw: true
    });
    const statusBreakdown = rows.map((row) => ({ status: row.status, count: Number(row.count) }));
    const countOf = (statuses) => statusBreakdown
        .filter((row) => statuses.includes(row.status))
        .reduce((sum, row) => sum + row.count, 0);
    const booked = countOf(BOOKED_STATUSES);
    const completed = countOf(['completed']);
    const fillRate = booked > 0 ? Math.round((completed / booked) * 1000) / 10 : 0;
    return { statusBreakdown, fillRate, booked };
};

const appointmentCount = ({ startDate, endDate }) => Appointment.count({
    where: {
        appointmentDate: { [Op.between]: [startDate, endDate] },
        active: true
    }
});

/**
 * GET /api/analytics/dashboard?dateRange=thisMonth|3months|6months|thisYear (default 6months)
 *
 * Revenue, appointment count and completion rate cover the selected period (which ends today);
 * `comparison` holds the same figures for the preceding period of equal length. Active patients
 * is a current headcount, not a period figure.
 */
exports.getDashboardMetrics = async (req, res) => {
    const { error, value } = dashboardQuerySchema.validate(req.query, { abortEarly: false });
    if (error) {
        return sendValidationError(res, toDetails(error));
    }

    try {
        const today = nowInClinic().date;
        const period = dashboardPeriod(value.dateRange, today);
        const previous = precedingPeriod(period);

        const [
            totalRevenue, activePatients, appointments, stats, revenueByMonth, growth,
            previousRevenue, previousAppointments, previousStats
        ] = await Promise.all([
            collectedRevenue(period.startDate, period.endDate),
            Patient.count({ where: { active: true } }),
            appointmentCount(period),
            appointmentStats(period),
            monthlyRevenue(period),
            patientGrowth(period),
            collectedRevenue(previous.startDate, previous.endDate),
            appointmentCount(previous),
            appointmentStats(previous)
        ]);

        return res.json({
            period: { dateRange: value.dateRange, ...period },
            previousPeriod: { startDate: previous.startDate, endDate: previous.endDate },
            kpis: {
                totalRevenue,
                activePatients,
                appointments,
                fillRate: stats.fillRate
            },
            comparison: {
                totalRevenue: previousRevenue,
                appointments: previousAppointments,
                // No booked appointments then: there is no rate to compare against.
                fillRate: previousStats.booked > 0 ? previousStats.fillRate : null
            },
            charts: {
                monthlyRevenue: revenueByMonth,
                patientGrowth: growth,
                statusBreakdown: stats.statusBreakdown
            }
        });
    } catch (err) {
        return sendError(res, err, 'Failed to fetch dashboard metrics');
    }
};

/**
 * The appointment the dentist should see next: the first waiting one that has not started yet,
 * otherwise the one in progress, otherwise the earliest still waiting.
 */
const pickNextAppointment = (appointments, currentTime) =>
    appointments.find((a) => WAITING_STATUSES.includes(a.status) && a.startTime.slice(0, 5) >= currentTime)
    || appointments.find((a) => a.status === 'in-progress')
    || appointments.find((a) => WAITING_STATUSES.includes(a.status));

exports.fillMonths = fillMonths;

exports.getDentistMetrics = async (req, res) => {
    try {
        const { date, time } = nowInClinic();
        const appointments = await Appointment.findAll({
            where: {
                dentistId: req.user.userId,
                appointmentDate: date,
                active: true,
                status: { [Op.ne]: 'cancelled' }
            },
            include: [{ model: Patient, as: 'patient', attributes: ['firstName', 'lastName', 'hn'] }],
            order: [['startTime', 'ASC']]
        });

        const next = pickNextAppointment(appointments, time);
        return res.json({
            todayAppointments: appointments.length,
            waitingQueue: appointments.filter((a) => WAITING_STATUSES.includes(a.status)).length,
            nextPatient: next && next.patient ? {
                name: `${next.patient.firstName} ${next.patient.lastName}`,
                time: next.startTime.slice(0, 5),
                treatment: next.serviceType,
                id: next.patient.hn
            } : null
        });
    } catch (err) {
        return sendError(res, err, 'Failed to fetch dentist metrics', { userId: req.user.userId });
    }
};
