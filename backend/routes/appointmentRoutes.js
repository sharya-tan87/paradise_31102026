/**
 * Appointment Routes
 * Public booking requests, the staff request queue and calendar appointments.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const {
    createAppointmentRequest,
    createStaffAppointmentRequest,
    getAppointmentRequest,
    listAppointmentRequests,
    updateAppointmentStatus
} = require('../controllers/appointmentController');
const {
    getCalendarAppointments,
    createAppointment,
    updateAppointment,
    deleteAppointment
} = require('../controllers/calendarController');
const { lookupRequestStatus } = require('../controllers/bookingStatusController');
const { validatePublicRequest, validateStaffRequest } = require('../middleware/validateAppointmentRequest');
const authenticate = require('../middleware/authenticate');
const authorizeRole = require('../middleware/authorizeRole');
const { booking } = require('../config/business');

const router = express.Router();

const CLINICAL_ROLES = ['staff', 'dentist', 'manager', 'admin'];
const clinical = [authenticate, authorizeRole(CLINICAL_ROLES)];

const bookingLimiter = rateLimit({
    windowMs: booking.rateLimit.windowMinutes * 60 * 1000,
    limit: booking.rateLimit.maxRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    // Only accepted requests count: they are what store data and send email/SMS.
    skipFailedRequests: true,
    message: {
        success: false,
        message: 'Too many booking requests from this device. Please try again later or call the clinic.'
    }
});

// Public booking form: POST /api/appointments/request
router.post('/request', bookingLimiter, validatePublicRequest, createAppointmentRequest);

// Public status lookup: POST /api/appointments/request/status { requestId, phone }.
// Every lookup counts, so request IDs and phone numbers cannot be guessed at speed.
const statusLookupLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({
        success: false,
        code: 'STATUS_RATE_LIMITED',
        message: 'Too many status lookups from this device. Please try again later.'
    })
});
router.post('/request/status', statusLookupLimiter, lookupRequestStatus);

// Staff walk-in / phone request: POST /api/appointments/requests
router.post('/requests', ...clinical, validateStaffRequest, createStaffAppointmentRequest);

// Calendar appointments
router.get('/calendar', ...clinical, getCalendarAppointments);
router.post('/', ...clinical, createAppointment);
router.patch('/:id', ...clinical, updateAppointment);
router.delete('/:id', ...clinical, deleteAppointment);

// Request queue
router.get('/', ...clinical, listAppointmentRequests);
router.patch('/:requestId/status', ...clinical, updateAppointmentStatus);
router.get('/:requestId', ...clinical, getAppointmentRequest);

module.exports = router;
