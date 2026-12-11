// Must match AuditLog.ACTIONS / ENTITY_TYPES on the server (the filters reject anything else).
export const AUDIT_ACTIONS = [
    'LOGIN_SUCCESS', 'LOGIN_FAILURE', 'LOGOUT', 'LOGOUT_ALL', 'PASSWORD_CHANGE', 'PASSWORD_RESET',
    'CREATE', 'UPDATE', 'DELETE', 'ROLE_CHANGE', 'SUSPEND', 'ACTIVATE', 'STATUS_TOGGLE', 'DEACTIVATE',
    'PAYMENT_RECORDED', 'REPORT_GENERATED'
];

export const AUDIT_ENTITY_TYPES = [
    'user', 'dentist_profile', 'service', 'procedure', 'promotion', 'testimonial', 'clinic_setting', 'expense', 'inventory_item', 'patient', 'invoice', 'report',
    'treatment', 'appointment', 'appointment_request'
];
