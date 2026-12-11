import axios from 'axios';
import i18n from '../i18n';
import { toLocalDateString } from '../utils/date';
import { localizeApiError } from './errorMessages';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api';
// Origin that serves /uploads (the API base URL without its trailing /api)
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

export const AUTH_EXPIRED_EVENT = 'auth:expired';

const USER_KEY = 'user';
const LEGACY_TOKEN_KEYS = ['accessToken', 'refreshToken'];

// ---------------------------------------------------------------------------
// Session storage (single source of truth: the `user` object incl. tokens)
// ---------------------------------------------------------------------------

const SESSION_EVENT = 'auth:session-changed';

const readRawUser = () => {
    try {
        return localStorage.getItem(USER_KEY);
    } catch {
        return null;
    }
};

export const parseStoredUser = (raw) => {
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
};

export const getStoredUser = () => parseStoredUser(readRawUser());

const writeUser = (user) => {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    window.dispatchEvent(new Event(SESSION_EVENT));
};

export const saveSession = ({ user, accessToken, refreshToken }) => {
    writeUser({ ...user, accessToken, refreshToken });
};

export const updateStoredUser = (changes) => {
    const current = getStoredUser();
    if (current) writeUser({ ...current, ...changes });
};

export const clearSession = () => {
    localStorage.removeItem(USER_KEY);
    LEGACY_TOKEN_KEYS.forEach((key) => localStorage.removeItem(key));
    window.dispatchEvent(new Event(SESSION_EVENT));
};

export const isAuthenticated = () => Boolean(getStoredUser()?.accessToken);

// useSyncExternalStore bindings (see utils/useSession.js)
export const subscribeSession = (callback) => {
    window.addEventListener(SESSION_EVENT, callback);
    window.addEventListener('storage', callback);
    return () => {
        window.removeEventListener(SESSION_EVENT, callback);
        window.removeEventListener('storage', callback);
    };
};
export const getSessionSnapshot = readRawUser;

// ---------------------------------------------------------------------------
// Axios instance
// ---------------------------------------------------------------------------

const api = axios.create({
    baseURL: API_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Public auth calls: never carry a (possibly stale) access token and never trigger a refresh
const PUBLIC_AUTH_PATHS = ['/auth/login', '/auth/refresh', '/auth/register', '/auth/forgot-password', '/auth/reset-password'];
const isAuthEndpoint = (url = '') => PUBLIC_AUTH_PATHS.some((path) => url.includes(path));

api.interceptors.request.use((config) => {
    if (config.data instanceof FormData) {
        // Let the browser set the multipart boundary
        delete config.headers['Content-Type'];
    }
    if (!isAuthEndpoint(config.url)) {
        const token = getStoredUser()?.accessToken;
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
    }
    return config;
});

/**
 * Converts any axios failure into `{ status, message, details, code, serverMessage }`.
 * status 0 means the server could not be reached; code is the server's
 * machine-readable error code when it sends one, otherwise null. `message` and each
 * detail's `message` are in the user's language (see services/errorMessages.js);
 * `serverMessage` keeps the server's original text.
 */
const normalizeError = async (error) => {
    const response = error.response;
    if (!response) {
        return { status: 0, message: i18n.t('errors.network'), details: [] };
    }
    let body = response.data;
    if (typeof Blob !== 'undefined' && body instanceof Blob) {
        try {
            body = JSON.parse(await body.text());
        } catch {
            body = null;
        }
    }
    return localizeApiError({
        status: response.status,
        message: (typeof body?.message === 'string' && body.message) || i18n.t('errors.generic'),
        details: Array.isArray(body?.details) ? body.details : [],
        code: typeof body?.code === 'string' ? body.code : null,
    });
};

const EXPIRED_FLAG_KEY = 'session-expired';

/**
 * Whether the last session ended because it could not be refreshed. Kept outside React
 * navigation state because the route guard and the expiry listener both redirect to /login
 * and the guard's redirect (which carries no flag) can win.
 */
export const wasSessionExpired = () => {
    try {
        return sessionStorage.getItem(EXPIRED_FLAG_KEY) === '1';
    } catch {
        return false;
    }
};

export const clearSessionExpired = () => {
    try {
        sessionStorage.removeItem(EXPIRED_FLAG_KEY);
    } catch {
        // nothing to clear
    }
};

const expireSession = () => {
    try {
        sessionStorage.setItem(EXPIRED_FLAG_KEY, '1');
    } catch {
        // Storage unavailable: the redirect still happens, only the notice is lost
    }
    clearSession();
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
};

let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
    failedQueue.forEach((promise) => (error ? promise.reject(error) : promise.resolve(token)));
    failedQueue = [];
};

const REFRESH_LOCK_NAME = 'pdcms-token-refresh';

/** Runs `task` while holding a lock shared by every tab of this origin. */
const withRefreshLock = (task) =>
    typeof navigator !== 'undefined' && navigator.locks
        ? navigator.locks.request(REFRESH_LOCK_NAME, task)
        : task();

const bearerToken = (request) => String(request.headers?.Authorization || '').replace(/^Bearer /, '');

/**
 * Exchanges the refresh token for a new session and returns the new access token.
 * The server treats a refresh token presented twice as stolen and ends every session,
 * so tabs take turns: a tab that finds another tab has already rotated the tokens
 * reuses them instead of presenting the old refresh token again.
 */
const refreshSession = (rejectedToken) =>
    withRefreshLock(async () => {
        const storedUser = getStoredUser();
        if (!storedUser?.refreshToken) {
            throw Object.assign(new Error('No refresh token'), { sessionMissing: true });
        }
        if (storedUser.accessToken && storedUser.accessToken !== rejectedToken) {
            return storedUser.accessToken;
        }
        const { data } = await axios.post(`${API_BASE_URL}/auth/refresh`, {
            refreshToken: storedUser.refreshToken,
        });
        saveSession({
            user: { ...storedUser, ...(data.user || {}) },
            accessToken: data.accessToken,
            refreshToken: data.refreshToken,
        });
        return data.accessToken;
    });

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        const canRefresh =
            error.response?.status === 401 &&
            originalRequest &&
            !originalRequest._retry &&
            !isAuthEndpoint(originalRequest.url);

        if (!canRefresh) {
            return Promise.reject(await normalizeError(error));
        }
        originalRequest._retry = true;

        if (isRefreshing) {
            const token = await new Promise((resolve, reject) => {
                failedQueue.push({ resolve, reject });
            });
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
        }

        isRefreshing = true;
        let token;
        try {
            token = await refreshSession(bearerToken(originalRequest));
        } catch (refreshError) {
            // The original 401 is what the caller sees when there is no session to refresh
            const normalized = await normalizeError(refreshError.sessionMissing ? error : refreshError);
            processQueue(normalized, null);
            // Only a missing session or an explicit rejection from the server ends the session;
            // a network blip does not
            const sessionEnded = refreshError.sessionMissing ? Boolean(getStoredUser()) : Boolean(refreshError.response);
            if (sessionEnded) expireSession();
            return Promise.reject(normalized);
        } finally {
            isRefreshing = false;
        }
        processQueue(null, token);
        originalRequest.headers.Authorization = `Bearer ${token}`;
        return api(originalRequest);
    }
);

export default api;

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const login = async (username, password) =>
    (await api.post('/auth/login', { username, password })).data;

export const refreshToken = async (token) =>
    (await api.post('/auth/refresh', { refreshToken: token })).data;

/** Self-service patient sign-up: { username, email, password, firstName, lastName } -> same body as login. */
export const registerAccount = async ({ username, email, password, firstName, lastName }) =>
    (await api.post('/auth/register', { username, email, password, firstName, lastName })).data;

/** Always resolves the same way whether or not the account exists (the server never tells). */
export const requestPasswordReset = async (email) =>
    (await api.post('/auth/forgot-password', { email })).data;

/** Sets a new password with the emailed token; 400 RESET_TOKEN_INVALID when expired, used or unknown. */
export const resetPassword = async (token, password) =>
    (await api.post('/auth/reset-password', { token, password })).data;

/**
 * Revokes the session on the server, then clears it locally. The local session is
 * always cleared; `serverRevoked` tells the caller whether the server call succeeded.
 */
export const logout = async () => {
    const stored = getStoredUser();
    let serverRevoked = false;
    try {
        if (stored?.accessToken) {
            await api.post('/auth/logout', { refreshToken: stored.refreshToken });
            serverRevoked = true;
        }
    } catch {
        serverRevoked = false;
    } finally {
        clearSession();
    }
    return { serverRevoked };
};

// ---------------------------------------------------------------------------
// Appointments & booking
// ---------------------------------------------------------------------------

export const submitAppointmentRequest = async (data) =>
    (await api.post('/appointments/request', data)).data;

/**
 * Public status lookup for a booking request: { requestId, phone (digits only) } ->
 * { data: { requestId, status, preferredDate, preferredTime, serviceType, createdAt, appointment } }.
 * 404 REQUEST_NOT_FOUND for an unknown reference or a phone that does not match.
 */
export const getAppointmentRequestStatus = async ({ requestId, phone }) =>
    (await api.post('/appointments/request/status', { requestId, phone })).data;

// Walk-in / manual request entered by clinic staff
export const createStaffAppointmentRequest = async (data) =>
    (await api.post('/appointments/requests', data)).data;

export const getAppointmentRequests = async (params) =>
    (await api.get('/appointments', { params })).data;

export const updateAppointmentStatus = async (
    requestId,
    status,
    patientDetails = null,
    appointmentDetails = null,
    patientHN = null
) => {
    const body = { status };
    if (patientDetails) body.patientDetails = patientDetails;
    if (appointmentDetails) body.appointmentDetails = appointmentDetails;
    if (patientHN) body.patientHN = patientHN;
    return (await api.patch(`/appointments/${requestId}/status`, body)).data;
};

const toDateParam = (value) => (value instanceof Date ? toLocalDateString(value) : value);

// start / end are inclusive YYYY-MM-DD strings (Date objects are converted to local dates)
export const getCalendarAppointments = async ({ start, end, ...rest } = {}) =>
    (await api.get('/appointments/calendar', {
        params: { ...rest, start: toDateParam(start), end: toDateParam(end) },
    })).data;

export const createAppointment = async (data) => (await api.post('/appointments', data)).data;

export const updateAppointment = async (id, data) => (await api.patch(`/appointments/${id}`, data)).data;

export const deleteAppointment = async (id) => (await api.delete(`/appointments/${id}`)).data;

// ---------------------------------------------------------------------------
// Patients
// ---------------------------------------------------------------------------

export const searchPatients = async (params) => (await api.get('/patients', { params })).data;

export const createPatient = async (data) => (await api.post('/patients', data)).data;

export const getPatient = async (hn) => (await api.get(`/patients/${hn}`)).data;

export const updatePatient = async (hn, data) => (await api.patch(`/patients/${hn}`, data)).data;

/** Deactivates the patient; the response's data.cancelledAppointments counts the cancelled upcoming appointments. */
export const deletePatient = async (hn) => (await api.delete(`/patients/${hn}`)).data;

/** { data: { upcomingAppointments } }: what deactivating the patient would cancel. */
export const getPatientDeactivationImpact = async (hn) => (await api.get(`/patients/${hn}/deactivation-impact`)).data;

/** Patient-role login accounts a patient record can be linked to (PATCH /patients/:hn with `userId`). */
export const getPatientAccounts = async () => (await api.get('/users', { params: { role: 'patient' } })).data;

// ---------------------------------------------------------------------------
// Patient portal (role patient; the server answers only with the caller's own records)
// ---------------------------------------------------------------------------

/** { data: { user, patient } }: patient is null until staff link the account to a patient record. */
export const getPortalMe = async () => (await api.get('/portal/me')).data;

/** { data: { linked, upcoming, past, requests } } */
export const getPortalAppointments = async () => (await api.get('/portal/appointments')).data;

/** { data: { linked, treatments } } */
export const getPortalTreatments = async () => (await api.get('/portal/treatments')).data;

/** { data: { linked, outstandingBalance, invoices } } */
export const getPortalInvoices = async () => (await api.get('/portal/invoices')).data;

// ---------------------------------------------------------------------------
// Users, dentists, analytics
// ---------------------------------------------------------------------------

export const getDentists = async () => (await api.get('/users', { params: { role: 'dentist' } })).data;

export const getDentistDashboardMetrics = async () => (await api.get('/analytics/dentist')).data;

export const getDashboardAnalytics = async (params) => (await api.get('/analytics/dashboard', { params })).data;

export const updateUserProfile = async (userId, data) => (await api.patch(`/users/${userId}/profile`, data)).data;

// ---------------------------------------------------------------------------
// Treatments
// ---------------------------------------------------------------------------

export const getTreatments = async (params) => (await api.get('/treatments', { params })).data;

export const createTreatment = async (data) => (await api.post('/treatments', data)).data;

export const updateTreatment = async (id, data) => (await api.patch(`/treatments/${id}`, data)).data;

export const getTreatmentDetails = async (id) => (await api.get(`/treatments/${id}`)).data;

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------

export const getInvoices = async (params) => (await api.get('/invoices', { params })).data;

export const getInvoice = async (invoiceNumber) => (await api.get(`/invoices/${invoiceNumber}`)).data;

// { patientHN, treatmentIds, dueDate?, discount?, vatIncluded? }
export const createInvoice = async (data) => (await api.post('/invoices', data)).data;

// Adds a payment to the invoice: { amount, paymentDate (YYYY-MM-DD), paymentMethod }
export const recordPayment = async (id, { amount, paymentDate, paymentMethod }) =>
    (await api.patch(`/invoices/${id}/payment`, { amount, paymentDate, paymentMethod })).data;

// ---------------------------------------------------------------------------
// Admin user management
// ---------------------------------------------------------------------------

export const getAdminUsers = async (params) => (await api.get('/admin/users', { params })).data;

export const createAdminUser = async (data) => (await api.post('/admin/users', data)).data;

export const updateAdminUser = async (id, data) => (await api.patch(`/admin/users/${id}`, data)).data;

export const deactivateAdminUser = async (id) => (await api.delete(`/admin/users/${id}`)).data;

export const activateAdminUser = async (id) => (await api.post(`/admin/users/${id}/activate`, {})).data;

/** Lifts a login lockout (admin only). */
export const unlockAdminUser = async (id) => (await api.post(`/admin/users/${id}/unlock`, {})).data;

export const resetAdminUserPassword = async (id, newPassword = null) =>
    (await api.post(`/admin/users/${id}/reset-password`, newPassword ? { newPassword } : {})).data;

export const deleteAdminUser = async (id) => (await api.delete(`/admin/users/${id}/hard-delete`)).data;

// Audit trail (admin only, read-only): { page, limit, from, to, actor, action, entityType }
export const getAuditLogs = async (params) => (await api.get('/admin/audit-logs', { params })).data;

// ---------------------------------------------------------------------------
// Expenses & inventory
// ---------------------------------------------------------------------------

export const getExpenses = async (params) => (await api.get('/expenses', { params })).data;

export const createExpense = async (data) => (await api.post('/expenses', data)).data;

export const updateExpense = async (id, data) => (await api.patch(`/expenses/${id}`, data)).data;

export const deleteExpense = async (id) => (await api.delete(`/expenses/${id}`)).data;

export const getInventory = async (params) => (await api.get('/inventory', { params })).data;

export const createInventoryItem = async (data) => (await api.post('/inventory', data)).data;

export const updateInventoryItem = async (id, data) => (await api.patch(`/inventory/${id}`, data)).data;

export const deleteInventoryItem = async (id) => (await api.delete(`/inventory/${id}`)).data;

/** Stock in / out / count adjustment. Resolves to { item, movement } with the new balance. */
export const recordStockMovement = async (id, { type, quantity, note }) =>
    (await api.post(`/inventory/${id}/movements`, { type, quantity, note })).data;

/** An item's movements, newest first: { item, data, pagination }. */
export const getStockMovements = async (id, params) => (await api.get(`/inventory/${id}/movements`, { params })).data;

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

export const getServices = async (params) => (await api.get('/services', { params })).data;

export const getPublicServices = async () => (await api.get('/services/public')).data;

export const getPublicDentists = async () => (await api.get('/dentist-profiles/public')).data;

export const getServiceCategories = async () => (await api.get('/services/categories')).data;

export const getServiceById = async (id) => (await api.get(`/services/${id}`)).data;

export const createService = async (data) => (await api.post('/services', data)).data;

export const updateService = async (id, data) => (await api.put(`/services/${id}`, data)).data;

export const deleteService = async (id) => (await api.delete(`/services/${id}`)).data;

export const toggleServiceStatus = async (id) => (await api.patch(`/services/${id}/toggle`, {})).data;

// ---------------------------------------------------------------------------
// Procedures (the clinic-maintained procedure list: names and prices)
// ---------------------------------------------------------------------------

/** Every procedure, inactive ones included (staff, dentist, manager, admin). */
export const getProcedures = async (params) => (await api.get('/procedures', { params })).data;

export const createProcedure = async (data) => (await api.post('/procedures', data)).data;

export const updateProcedure = async (id, data) => (await api.put(`/procedures/${id}`, data)).data;

/** Deactivates an active procedure and reactivates an inactive one; procedures are never deleted. */
export const toggleProcedureStatus = async (id) => (await api.patch(`/procedures/${id}/toggle`, {})).data;

/** Sets the order: the listed ids first, in this order. */
export const reorderProcedures = async (ids) => (await api.put('/procedures/order', { ids })).data;

// ---------------------------------------------------------------------------
// Website content (home-page promotions and testimonials, maintained by the clinic)
// ---------------------------------------------------------------------------

/** Published promotions and testimonials for the public home page: { promotions, testimonials }. */
export const getPublicSiteContent = async () => (await api.get('/site-content/public')).data;

/**
 * Manager/admin calls for one kind of website content ('promotions' | 'testimonials'):
 * list (drafts included), create, update, togglePublished, reorder (ids in the wanted order), remove.
 */
export const siteContentApi = (kind) => ({
    list: async () => (await api.get(`/site-content/${kind}`)).data,
    create: async (data) => (await api.post(`/site-content/${kind}`, data)).data,
    update: async (id, data) => (await api.put(`/site-content/${kind}/${id}`, data)).data,
    togglePublished: async (id) => (await api.patch(`/site-content/${kind}/${id}/toggle`, {})).data,
    reorder: async (ids) => (await api.put(`/site-content/${kind}/order`, { ids })).data,
    remove: async (id) => (await api.delete(`/site-content/${kind}/${id}`)).data,
});

// ---------------------------------------------------------------------------
// Clinic settings (clinic-wide choices the managers make in the app)
// ---------------------------------------------------------------------------

/** { toothNumbering: 'universal' | 'fdi' } for every signed-in user, patients included. */
export const getClinicSettings = async () => (await api.get('/settings')).data;

/** Changes one or more settings (manager, admin); resolves to the complete settings. */
export const updateClinicSettings = async (changes) => (await api.put('/settings', changes)).data;

// ---------------------------------------------------------------------------
// Dentist profiles
// ---------------------------------------------------------------------------

export const getDentistProfiles = async () => (await api.get('/dentist-profiles')).data;

export const getDentistProfileByUserId = async (userId) => (await api.get(`/dentist-profiles/user/${userId}`)).data;

export const getDentistProfileById = async (id) => (await api.get(`/dentist-profiles/${id}`)).data;

export const upsertDentistProfile = async (userId, data) =>
    (await api.put(`/dentist-profiles/user/${userId}`, data)).data;

export const updateDentistServices = async (profileId, data) =>
    (await api.put(`/dentist-profiles/${profileId}/services`, data)).data;

export const getSpecializations = async () => (await api.get('/dentist-profiles/specializations')).data;
