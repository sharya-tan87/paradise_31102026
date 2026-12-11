import React, { useEffect } from 'react';
import { BrowserRouter as Router, useLocation, useNavigate } from 'react-router-dom';
import ScrollToTop from './components/ScrollToTop';
import AppRoutes from './routes/AppRoutes';
import { AUTH_EXPIRED_EVENT } from './services/api';
import LanguageSync from './components/LanguageSync';

// Sends the user to the login page when the API layer reports that the session can no longer be refreshed
const SessionExpiryListener = () => {
    const navigate = useNavigate();
    const location = useLocation();

    useEffect(() => {
        const handleExpired = () => navigate('/login', { replace: true, state: { from: location, expired: true } });
        window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
        return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    }, [navigate, location]);

    return null;
};

function App() {
    return (
        <Router basename={import.meta.env.BASE_URL}>
            <LanguageSync />
            <ScrollToTop />
            <SessionExpiryListener />
            <AppRoutes />
        </Router>
    );
}

export default App;
