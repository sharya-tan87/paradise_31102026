/**
 * Email Service
 * Handles sending email notifications using Nodemailer
 */
const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');
const logger = require('../utils/logger');
const { clinic } = require('../config/business');

// Create reusable transporter
let transporter = null;

/**
 * Initialize the email transporter
 * Creates a Nodemailer transport with SMTP settings from environment variables
 */
const initializeTransporter = () => {
    if (transporter) return transporter;

    // Check if email is configured
    if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
        logger.warn('Email service not configured - SMTP settings missing');
        return null;
    }

    transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT) || 465,
        secure: process.env.SMTP_SECURE !== 'false', // Default to true for port 465
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
        },
        // Allow self-signed certificates in development
        tls: {
            rejectUnauthorized: process.env.NODE_ENV === 'production'
        }
    });

    return transporter;
};

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

/**
 * Load and render an HTML email template.
 * `{{#if key}}...{{/if}}` blocks are kept only when `key` is truthy; every `{{key}}` is replaced
 * by its HTML-escaped value in a single pass, so user input can neither inject markup nor be
 * re-interpreted as template syntax.
 * @param {string} templateName - Name of the template file
 * @param {Object} variables - Variables to replace in the template
 * @returns {string} Rendered HTML
 */
const renderTemplate = (templateName, variables) => {
    const templatePath = path.join(__dirname, '..', 'templates', 'email', templateName);
    const template = fs.readFileSync(templatePath, 'utf-8');

    return template
        .replace(/{{#if (\w+)}}([\s\S]*?){{\/if}}/g, (match, key, content) => (variables[key] ? content : ''))
        .replace(/{{(\w+)}}/g, (match, key) => escapeHtml(variables[key] || 'N/A'));
};

/**
 * Format date for display in email
 * @param {string} dateString - Date in YYYY-MM-DD format
 * @returns {string} Formatted date
 */
const formatDate = (dateString) => {
    if (!dateString) return 'Not specified';
    // A 'YYYY-MM-DD' string parses as UTC midnight; format it in UTC so the day never shifts.
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' };
    return new Date(dateString).toLocaleDateString('en-US', options);
};

/**
 * Send appointment notification email to clinic admin
 * @param {Object} appointmentData - Appointment request data
 * @param {string} appointmentData.requestId - Unique request identifier
 * @param {string} appointmentData.name - Patient's full name
 * @param {string} appointmentData.phone - Patient's phone number
 * @param {string} appointmentData.email - Patient's email
 * @param {string} appointmentData.preferredDate - Preferred appointment date
 * @param {string} appointmentData.preferredTime - Preferred appointment time
 * @param {string} appointmentData.serviceType - Type of dental service
 * @param {string} [appointmentData.notes] - Additional notes
 * @returns {Promise<boolean>} Success status
 */
const sendAppointmentNotificationEmail = async (appointmentData) => {
    const transport = initializeTransporter();

    if (!transport) {
        logger.logNotification('email', false, {
            requestId: appointmentData.requestId,
            reason: 'Email service not configured'
        });
        return false;
    }

    try {
        // Prepare template variables
        const templateVars = {
            patientName: appointmentData.name,
            patientPhone: appointmentData.phone,
            patientEmail: appointmentData.email,
            preferredDate: formatDate(appointmentData.preferredDate),
            preferredTime: appointmentData.preferredTime,
            serviceType: appointmentData.serviceType,
            notes: appointmentData.notes || '',
            requestId: appointmentData.requestId,
            adminUrl: process.env.ADMIN_URL || 'http://localhost:5173',
            clinicName: clinic.name,
            clinicAddress: clinic.address,
            clinicPhone: clinic.phone,
            clinicEmail: clinic.email
        };

        // Render email HTML
        const html = renderTemplate('appointmentRequest.html', templateVars);

        // Email options
        const mailOptions = {
            from: process.env.EMAIL_FROM || '"Paradise Dental" <noreply@paradisedental.com>',
            to: process.env.ADMIN_EMAIL,
            subject: 'New Appointment Request - Paradise Dental',
            html: html,
            // Plain text fallback
            text: `
New Appointment Request - Paradise Dental

Patient Information:
- Name: ${templateVars.patientName}
- Phone: ${templateVars.patientPhone}
- Email: ${templateVars.patientEmail}

Requested Appointment:
- Date: ${templateVars.preferredDate}
- Time: ${templateVars.preferredTime}
- Service: ${templateVars.serviceType}

${templateVars.notes ? `Additional Notes: ${templateVars.notes}` : ''}

Reference ID: ${templateVars.requestId}
            `.trim()
        };

        // Check if admin email is configured
        if (!mailOptions.to) {
            logger.logNotification('email', false, {
                requestId: appointmentData.requestId,
                reason: 'Admin email not configured'
            });
            return false;
        }

        // Send email
        const info = await transport.sendMail(mailOptions);

        logger.logNotification('email', true, {
            requestId: appointmentData.requestId,
            messageId: info.messageId
        });

        return true;
    } catch (error) {
        logger.logNotification('email', false, {
            requestId: appointmentData.requestId,
            error: error.message,
            code: error.code
        });
        return false;
    }
};

/**
 * Verify email service configuration
 * @returns {Promise<boolean>} Whether the email service is properly configured
 */
const verifyEmailService = async () => {
    const transport = initializeTransporter();

    if (!transport) {
        return false;
    }

    try {
        await transport.verify();
        logger.info('Email service verified successfully');
        return true;
    } catch (error) {
        logger.error('Email service verification failed', { error: error.message });
        return false;
    }
};

/**
 * Public base URL of the web app for links sent to users: scheme, host AND the SPA's base path
 * (e.g. http://localhost:5173/paradise_31102026), without a trailing slash.
 * APP_PUBLIC_URL, falling back to ADMIN_URL (already documented as including the base path),
 * then FRONTEND_URL (origin only).
 * @returns {string}
 */
const publicAppUrl = () => {
    const base = process.env.APP_PUBLIC_URL || process.env.ADMIN_URL || process.env.FRONTEND_URL || 'http://localhost:5173';
    return base.trim().replace(/\/+$/, '');
};

/** True when SMTP settings are present (an email can at least be attempted). */
const isEmailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);

/**
 * Send a bilingual (Thai + English) password reset email.
 * The reset URL contains a secret token: it is never logged here.
 * @param {Object} params
 * @param {string} params.to - Recipient email
 * @param {string} params.displayName - Name used in the greeting
 * @param {string} params.resetUrl - Full reset link (contains the raw token)
 * @param {number} params.expiresMinutes - Link lifetime shown to the user
 * @param {string} [params.userId] - For logging only
 * @returns {Promise<{ sent: boolean, configured: boolean }>}
 */
const sendPasswordResetEmail = async ({ to, displayName, resetUrl, expiresMinutes, userId }) => {
    if (!isEmailConfigured()) {
        logger.logNotification('email', false, { type: 'password_reset', userId, reason: 'Email service not configured' });
        return { sent: false, configured: false };
    }
    const transport = initializeTransporter();

    try {
        const templateVars = {
            displayName,
            resetUrl,
            expiresMinutes: String(expiresMinutes),
            clinicName: clinic.name,
            clinicAddress: clinic.address,
            clinicPhone: clinic.phone,
            clinicEmail: clinic.email
        };
        const html = renderTemplate('password-reset.html', templateVars);
        const info = await transport.sendMail({
            from: process.env.EMAIL_FROM || '"Paradise Dental" <noreply@paradisedental.com>',
            to,
            subject: `รีเซ็ตรหัสผ่าน / Reset your password - ${clinic.name}`,
            html,
            text: [
                `เรียน คุณ${displayName}`,
                '',
                `เราได้รับคำขอให้ตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณที่ ${clinic.name}`,
                `เปิดลิงก์ด้านล่างเพื่อตั้งรหัสผ่านใหม่ (ใช้ได้ภายใน ${expiresMinutes} นาที และใช้ได้ครั้งเดียว):`,
                resetUrl,
                'หากคุณไม่ได้เป็นผู้ขอ ไม่ต้องดำเนินการใด ๆ',
                '',
                `Dear ${displayName},`,
                '',
                `We received a request to reset the password of your ${clinic.name} account.`,
                `Open the link below to choose a new password (expires in ${expiresMinutes} minutes, single use):`,
                resetUrl,
                'If you did not ask for this, you can ignore this email.'
            ].join('\n')
        });
        logger.logNotification('email', true, { type: 'password_reset', userId, messageId: info.messageId });
        return { sent: true, configured: true };
    } catch (error) {
        logger.logNotification('email', false, { type: 'password_reset', userId, error: error.message, code: error.code });
        return { sent: false, configured: true };
    }
};

module.exports = {
    sendAppointmentNotificationEmail,
    sendPasswordResetEmail,
    publicAppUrl,
    isEmailConfigured,
    verifyEmailService,
    initializeTransporter
};
