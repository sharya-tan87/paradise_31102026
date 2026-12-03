import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import useSession from '../utils/useSession';

/**
 * Admits only a signed-in user whose role is listed in `allowedRoles` (exact match,
 * mirroring the backend's authorizeRole). An empty list admits any signed-in user.
 */
const ProtectedRoute = ({ children, allowedRoles = [] }) => {
    const user = useSession();
    const location = useLocation();

    if (!user?.accessToken) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
        return <Navigate to="/unauthorized" replace />;
    }

    return children;
};

export default ProtectedRoute;
