import axios from 'axios';
import i18n from '../i18n';
import { toLocalDateString } from '../utils/date';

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

const isAuthEndpoint = (url = '') => url.includes('/auth/login') || url.includes('/auth/refresh');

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
 * Converts any axios failure into `{ status, message, details, code }`.
 * status 0 means the server could not be reached; code is the server's
 * machine-readable error code when it sends one, otherwise null.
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
    return {
        status: response.status,
        message: (typeof body?.message === 'string' && body.message) || i18n.t('errors.generic'),
        details: Array.isArray(body?.details) ? body.details : [],
        code: typeof body?.code === 'string' ? body.code : null,
    };
};

const expireSession = () => {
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

export const deletePatient = async (hn) => (await api.delete(`/patients/${hn}`)).data;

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

export const resetAdminUserPassword = async (id, newPassword = null) =>
    (await api.post(`/admin/users/${id}/reset-password`, newPassword ? { newPassword } : {})).data;

export const deleteAdminUser = async (id) => (await api.delete(`/admin/users/${id}/hard-delete`)).data;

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

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

export const getServices = async (params) => (await api.get('/services', { params })).data;

export const getPublicServices = async () => (await api.get('/services/public')).data;

export const getServiceCategories = async () => (await api.get('/services/categories')).data;

export const getServiceById = async (id) => (await api.get(`/services/${id}`)).data;

export const createService = async (data) => (await api.post('/services', data)).data;

export const updateService = async (id, data) => (await api.put(`/services/${id}`, data)).data;

export const deleteService = async (id) => (await api.delete(`/services/${id}`)).data;

export const toggleServiceStatus = async (id) => (await api.patch(`/services/${id}/toggle`, {})).data;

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
