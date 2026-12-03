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
