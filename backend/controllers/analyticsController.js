const Joi = require('joi');
const { Op, fn, col } = require('sequelize');
const { Patient, Appointment, Payment } = require('../models');
const { toDetails, sendValidationError } = require('../utils/validation');
const { toBaht } = require('../utils/money');
const { nowInClinic, monthRange, clinicUtcOffset, startOfClinicDay } = require('../utils/clinicTime');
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

const monthLabel = (monthKey) => {
    const [year, month] = monthKey.split('-');
    return `${MONTH_NAMES[Number(month) - 1]} ${year.slice(2)}`;
};

// Revenue is the payments received in the period (by payment date), the same basis as the reports.
const collectedRevenue = async (startDate, endDate) => {
    const { total } = await Payment.summarise(startDate, endDate);
    return toBaht(total);
};

const monthlyRevenue = async ({ startDate, endDate }) => {
    const rows = await Payment.summariseByMonth(startDate, endDate);
    return rows.map((row) => ({ month: monthLabel(row.month), revenue: toBaht(row.total) }));
};

// created_at is stored in UTC; group it by the clinic-local month it falls in.
const patientGrowth = async ({ startDate }) => {
    const monthKey = fn('DATE_FORMAT', fn('CONVERT_TZ', col('created_at'), '+00:00', clinicUtcOffset()), '%Y-%m');
    const rows = await Patient.findAll({
        attributes: [[monthKey, 'month'], [fn('COUNT', col('id')), 'count']],
        where: { created_at: { [Op.gte]: startOfClinicDay(startDate) } },
        group: [monthKey],
        order: [[monthKey, 'ASC']],
        raw: true
    });
    return rows.map((row) => ({ month: monthLabel(row.month), count: Number(row.count) }));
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
    return { statusBreakdown, fillRate };
};

exports.getDashboardMetrics = async (req, res) => {
    const { error, value } = dashboardQuerySchema.validate(req.query, { abortEarly: false });
    if (error) {
        return sendValidationError(res, toDetails(error));
    }

    try {
        const today = nowInClinic().date;
        const period = dashboardPeriod(value.dateRange, today);
        const currentMonth = monthRange(today);

        const [totalRevenue, activePatients, appointmentsThisMonth, stats, revenueByMonth, growth] = await Promise.all([
            collectedRevenue(currentMonth.start, currentMonth.end),
            Patient.count({ where: { active: true } }),
            Appointment.count({
                where: {
                    appointmentDate: { [Op.between]: [currentMonth.start, currentMonth.end] },
                    active: true
                }
            }),
            appointmentStats(period),
            monthlyRevenue(period),
            patientGrowth(period)
        ]);

        return res.json({
            kpis: {
                totalRevenue,
                activePatients,
                appointmentsThisMonth,
                fillRate: stats.fillRate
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
