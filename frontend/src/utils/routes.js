const DASHBOARD_ROLES = ['admin', 'manager', 'dentist', 'staff', 'patient'];

/** Landing dashboard for a role; unknown roles fall back to the login page. */
export const getDashboardPath = (role) => (DASHBOARD_ROLES.includes(role) ? `/dashboard/${role}` : '/login');
