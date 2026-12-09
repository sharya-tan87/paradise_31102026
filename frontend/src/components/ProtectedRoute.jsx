import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import useSession from '../utils/useSession';
import { getDashboardPath } from '../utils/routes';

/**
 * Admits only a signed-in user whose role is listed in `allowedRoles` (exact match,
 * mirroring the backend's authorizeRole). An empty list admits any signed-in user.
 *
 * A user who was sent here by the login page (it restores the page that was open when
 * the previous session ended, possibly someone else's on a shared computer) and may not
 * see it lands on their own dashboard instead of the "access denied" page.
 */
const ProtectedRoute = ({ children, allowedRoles = [] }) => {
    const user = useSession();
    const location = useLocation();

    if (!user?.accessToken) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        const restoredAfterLogin = Boolean(location.state?.restoredAfterLogin);
        return <Navigate to={restoredAfterLogin ? getDashboardPath(user.role) : '/unauthorized'} replace />;
    }

    return children;
};

export default ProtectedRoute;
