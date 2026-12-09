import React, { useState, useEffect, useRef } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Calendar, LogIn, Globe, LogOut, User, LayoutDashboard } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { logout } from '../services/api';
import useSession from '../utils/useSession';
import { getDashboardPath } from '../utils/routes';

const Header = () => {
    const { t, i18n } = useTranslation();
    const location = useLocation();
    const navigate = useNavigate();
    const user = useSession();
    const isAuthenticated = Boolean(user?.accessToken);
    // Public nav belongs on public pages for everyone; only management routes drop it
    const isManagementPage = location.pathname.startsWith('/dashboard');
    const profileMenuRef = useRef(null);

    // A menu is open only for the page it was opened on, so navigating closes it without an effect
    const [mobileMenuPath, setMobileMenuPath] = useState(null);
    const [profileMenuPath, setProfileMenuPath] = useState(null);
    const isMobileMenuOpen = mobileMenuPath === location.pathname;
    const isProfileMenuOpen = profileMenuPath === location.pathname;
    const [scrolled, setScrolled] = useState(false);

    const setMobileMenuOpen = (open) => setMobileMenuPath(open ? location.pathname : null);
    const setProfileMenuOpen = (open) => setProfileMenuPath(open ? location.pathname : null);

    // The staff and patient areas are Thai only
    useEffect(() => {
        if (isAuthenticated && i18n.language !== 'th') {
            i18n.changeLanguage('th');
        }
    }, [isAuthenticated, i18n]);

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 20);
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    useEffect(() => {
        const handleEscape = (e) => {
            if (e.key === 'Escape') {
                setMobileMenuPath(null);
                setProfileMenuPath(null);
            }
        };
        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
    }, []);

    useEffect(() => {
        if (!isProfileMenuOpen) return undefined;
        const handleClickOutside = (event) => {
            if (!profileMenuRef.current?.contains(event.target)) {
                setProfileMenuPath(null);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isProfileMenuOpen]);

    const toggleLanguage = () => {
        i18n.changeLanguage(i18n.language === 'en' ? 'th' : 'en');
    };

    const handleLogout = async () => {
        await logout();
        navigate('/', { replace: true });
    };

    const dashboardLink = getDashboardPath(user?.role);

    const navLinkClass = ({ isActive }) =>
        isActive
            ? "bg-brand-light text-brand-dark px-3 xl:px-4 py-2 rounded-lg font-medium font-prompt transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            : "text-brand-dark hover:text-brand px-3 xl:px-4 py-2 rounded-lg transition-colors font-prompt font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

    const mobileNavLinkClass = ({ isActive }) =>
        isActive
            ? "block px-4 py-3 rounded-md text-base font-medium text-brand-dark bg-brand-light font-prompt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            : "block px-4 py-3 rounded-md text-base font-medium text-brand-dark hover:text-brand hover:bg-brand-light/50 font-prompt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

    const languageLabel = i18n.language === 'en' ? t('header.switchToThai') : t('header.switchToEnglish');
    const showBookingButton = !isAuthenticated || user.role === 'patient';

    return (
        <header
            className={`sticky top-0 z-50 transition-all duration-300 ${scrolled ? 'bg-white shadow-md py-2' : 'bg-transparent py-4'
                }`}
        >
            <div className={`${isManagementPage ? 'w-full px-6' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8'}`}>
                <div className="flex justify-between items-center">
                    {/* Logo Section */}
                    <div className="flex-shrink-0 flex items-center">
                        <Link to="/" className="flex items-center group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                            <img src={`${import.meta.env.BASE_URL}img/paradise-logo.png`} alt="Paradise Dental Clinic" className="h-[53px] w-auto" />
                        </Link>
                    </div>

                    {/* Desktop Navigation */}
                    {!isManagementPage && (
                        <nav className="hidden lg:flex items-center space-x-1">
                            <NavLink to="/" className={navLinkClass}>
                                {t('header.home')}
                            </NavLink>
                            <NavLink to="/about" className={navLinkClass}>
                                {t('header.about')}
                            </NavLink>
                            <NavLink to="/services" className={navLinkClass}>
                                {t('header.services')}
                            </NavLink>
                            <NavLink to="/blog" className={navLinkClass}>
                                {t('header.blog')}
                            </NavLink>
                            <NavLink to="/contact" className={navLinkClass}>
                                {t('header.contact')}
                            </NavLink>
                        </nav>
                    )}

                    {/* Desktop Action Buttons */}
                    <div className="hidden lg:flex items-center space-x-2 xl:space-x-4">
                        {!isAuthenticated && (
                            <button
                                type="button"
                                onClick={toggleLanguage}
                                className="flex items-center gap-1 text-brand-dark hover:text-brand font-medium font-prompt px-3 py-2 rounded-lg hover:bg-brand-light/50 transition-colors uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                aria-label={languageLabel}
                            >
                                <Globe className="h-5 w-5" aria-hidden="true" />
                                <span>{i18n.language}</span>
                            </button>
                        )}

                        {isAuthenticated && (
                            <div className="flex items-center gap-1 text-text-secondary font-medium font-prompt px-3 py-2 rounded-lg uppercase cursor-default">
                                <Globe className="h-5 w-5" aria-hidden="true" />
                                <span>TH</span>
                            </div>
                        )}

                        {isAuthenticated ? (
                            <div className="relative" ref={profileMenuRef}>
                                <button
                                    type="button"
                                    aria-haspopup="menu"
                                    aria-expanded={isProfileMenuOpen}
                                    aria-label={t('header.profileMenu')}
                                    onClick={() => setProfileMenuOpen(!isProfileMenuOpen)}
                                    className="flex items-center gap-2 bg-white border border-brand-light text-brand-dark px-4 py-2 rounded-lg font-medium font-prompt hover:bg-brand-light/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                >
                                    <div className="w-8 h-8 rounded-full bg-brand/10 flex items-center justify-center text-brand">
                                        <User className="h-5 w-5" aria-hidden="true" />
                                    </div>
                                    <span className={`max-w-[100px] truncate ${isManagementPage ? '' : 'hidden xl:inline'}`}>
                                        {user.username}
                                    </span>
                                </button>

                                {isProfileMenuOpen && (
                                    <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-brand-light py-1 origin-top-right transform transition-all duration-200 z-50">
                                        <div className="px-4 py-3 border-b border-brand-light">
                                            <p className="text-sm font-medium text-brand-dark truncate">
                                                {user.username}
                                            </p>
                                            <p className="text-xs text-text-secondary truncate">
                                                {t(`roles.${user.role}`, user.role)}
                                            </p>
                                        </div>

                                        <Link
                                            to={dashboardLink}
                                            className="flex items-center w-full px-4 py-2 text-sm text-body hover:bg-brand-light/50 hover:text-brand transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                                            onClick={() => setProfileMenuOpen(false)}
                                        >
                                            <LayoutDashboard className="h-4 w-4 mr-2" aria-hidden="true" />
                                            {t('dashboard.title')}
                                        </Link>

                                        <button
                                            type="button"
                                            onClick={handleLogout}
                                            className="flex items-center w-full px-4 py-2 text-sm text-status-danger hover:bg-brand-light/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                                        >
                                            <LogOut className="h-4 w-4 mr-2" aria-hidden="true" />
                                            {t('header.logout')}
                                        </button>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <Link to="/login" className="flex items-center gap-2 text-brand-dark hover:text-brand font-medium font-prompt px-3 py-2 rounded-lg hover:bg-brand-light/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                                <LogIn className="h-5 w-5" aria-hidden="true" />
                                <span>{t('header.login')}</span>
                            </Link>
                        )}

                        {showBookingButton && (
                            <Link
                                to="/booking"
                                className="flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-full font-prompt font-semibold hover:bg-brand-dark transition-all duration-300 shadow-lg shadow-brand/30 hover:shadow-brand/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                            >
                                <Calendar className="h-5 w-5" aria-hidden="true" />
                                <span>{t('header.bookAppointment')}</span>
                            </Link>
                        )}
                    </div>

                    {/* Mobile Menu Button */}
                    <div className="flex items-center lg:hidden gap-4">
                        {!isAuthenticated && (
                            <button
                                type="button"
                                onClick={toggleLanguage}
                                aria-label={languageLabel}
                                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-brand-dark font-medium font-prompt uppercase p-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                                {i18n.language}
                            </button>
                        )}
                        {isAuthenticated && (
                            <span className="text-text-secondary font-medium font-prompt uppercase">TH</span>
                        )}

                        <button
                            onClick={() => setMobileMenuOpen(!isMobileMenuOpen)}
                            type="button"
                            className="text-brand-dark hover:text-brand p-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand transition-colors"
                            aria-expanded={isMobileMenuOpen}
                            aria-controls="mobile-navigation"
                            aria-label={t('header.toggleMenu')}
                        >
                            {isMobileMenuOpen ? (
                                <X className="h-8 w-8" aria-hidden="true" />
                            ) : (
                                <Menu className="h-8 w-8" aria-hidden="true" />
                            )}
                        </button>
                    </div>
                </div>
            </div>

            {/* Mobile Navigation Menu */}
            <div
                id="mobile-navigation"
                className={`lg:hidden bg-white border-t border-brand-light overflow-hidden transition-all duration-300 ease-in-out motion-reduce:transition-none ${isMobileMenuOpen ? 'max-h-[600px] opacity-100' : 'max-h-0 opacity-0 invisible'
                    }`}
            >
                <div className="px-4 pt-4 pb-6 space-y-2 shadow-inner">
                    {!isManagementPage && (
                        <>
                            <NavLink to="/" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                                {t('header.home')}
                            </NavLink>
                            <NavLink to="/about" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                                {t('header.about')}
                            </NavLink>
                            <NavLink to="/services" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                                {t('header.services')}
                            </NavLink>
                            <NavLink to="/blog" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                                {t('header.blog')}
                            </NavLink>
                            <NavLink to="/contact" onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
                                {t('header.contact')}
                            </NavLink>
                        </>
                    )}

                    <div className="border-t border-brand-light my-4 pt-4 space-y-4">
                        {isAuthenticated ? (
                            <>
                                <Link
                                    to={dashboardLink}
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="flex items-center justify-center gap-2 w-full text-brand-dark hover:text-brand font-medium font-prompt py-3 rounded-lg hover:bg-brand-light/50 active:bg-brand-light transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                                >
                                    <LayoutDashboard className="h-5 w-5" aria-hidden="true" />
                                    <span>{t('dashboard.title')}</span>
                                </Link>
                                <button
                                    type="button"
                                    onClick={handleLogout}
                                    className="flex items-center justify-center gap-2 w-full text-status-danger font-medium font-prompt py-3 rounded-lg hover:bg-brand-light/50 active:bg-brand-light transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                                >
                                    <LogOut className="h-5 w-5" aria-hidden="true" />
                                    <span>{t('header.logout')}</span>
                                </button>
                            </>
                        ) : (
                            <Link
                                to="/login"
                                onClick={() => setMobileMenuOpen(false)}
                                className="flex items-center justify-center gap-2 w-full text-brand-dark hover:text-brand font-medium font-prompt py-3 rounded-lg hover:bg-brand-light/50 active:bg-brand-light transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                            >
                                <LogIn className="h-5 w-5" aria-hidden="true" />
                                <span>{t('header.login')}</span>
                            </Link>
                        )}

                        {showBookingButton && (
                            <Link
                                to="/booking"
                                onClick={() => setMobileMenuOpen(false)}
                                className="flex items-center justify-center gap-2 w-full bg-brand text-white py-3.5 rounded-full font-prompt font-semibold hover:bg-brand-dark transition-all duration-300 shadow-lg shadow-brand/30 active:transform active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                            >
                                <Calendar className="h-5 w-5" aria-hidden="true" />
                                <span>{t('header.bookAppointment')}</span>
                            </Link>
                        )}
                    </div>
                </div>
            </div>
        </header>
    );
};

export default Header;
