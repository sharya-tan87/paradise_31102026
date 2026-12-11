import React, { forwardRef } from 'react';
import { Link, NavLink, Navigate } from 'react-router-dom';
import { useLocalizedPath } from './useLocalizedPath';

/** Router links that stay in the visitor's language; the rules live in useLocalizedPath.js. */

export const LocalizedLink = forwardRef(function LocalizedLink({ to, ...props }, ref) {
    const localize = useLocalizedPath();
    return <Link ref={ref} to={localize(to)} {...props} />;
});

export const LocalizedNavLink = forwardRef(function LocalizedNavLink({ to, ...props }, ref) {
    const localize = useLocalizedPath();
    return <NavLink ref={ref} to={localize(to)} {...props} />;
});

export const LocalizedNavigate = ({ to, ...props }) => {
    const localize = useLocalizedPath();
    return <Navigate to={localize(to)} {...props} />;
};
