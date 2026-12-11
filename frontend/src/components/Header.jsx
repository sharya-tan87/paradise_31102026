import React, { useState, useEffect } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Menu as MenuIcon, X, Calendar, LogIn, Globe, LogOut, User, LayoutDashboard } from 'lucide-react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { logout } from '../services/api';
import { enterDashboardArea, leaveThaiOnlyArea, isLocaleLoaded, loadLocale, switchLanguage } from '../i18n';
import { LocalizedLink as Link, LocalizedNavLink as NavLink } from '../utils/localizedRouting';
import { useLocalizedNavigate } from '../utils/useLocalizedPath';
import { hasEnglishPrefix, isPublicPath, localizePath, stripLanguagePrefix } from '../seo/localePaths';
import useSession from '../utils/useSession';
import { getDashboardPath } from '../utils/routes';

// The patient portal also needs the dashboard part of a language's strings (see locales/namespaces.js)
const PUBLIC_PARTS = ['public'];
const PORTAL_PARTS = ['public', 'dashboard'];

// Each language is named in its own script, so a visitor who cannot read the current one still finds theirs
const LANGUAGE_NAMES = { th: 'ไทย', en: 'English' };

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand';

/** Display name of the signed-in user: first + last name when the account has them, else the username. */
const getDisplayName = (user) =>
    [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.username || '';

/**
 * Site header.
 *   appShell  boolean (default false): compact fixed-height bar for the staff app (DashboardLayout).
 *             It has no hamburger or mobile panel of its own (the dashboard drawer is the one menu)
 *             and shows the account menu at every width.
 *
 * Language: public pages follow their URL (/en/...). Under /dashboard staff roles are Thai only and
 * get no toggle; a patient keeps their own choice there and can change it with the same toggle.
 */
const Header = ({ appShell = false }) => {
    const { t, i18n } = useTranslation();
    const location = useLocation();
    const navigate = useLocalizedNavigate();
    const user = useSession();
    const isAuthenticated = Boolean(user?.accessToken);
    // Public nav belongs on public pages for everyone; only management routes drop it
    const isManagementPage = location.pathname.startsWith('/dashboard');
    const role = user?.role;
    const isPatientPortal = isManagementPage && role === 'patient';

    // The mobile menu is open only for the page it was opened on, so navigating closes it without an effect
    const [mobileMenuPath, setMobileMenuPath] = useState(null);
    const isMobileMenuOpen = !appShell && mobileMenuPath === location.pathname;
    const [scrolled, setScrolled] = useState(false);

    const setMobileMenuOpen = (open) => setMobileMenuPath(open ? location.pathname : null);

    // Staff screens (/dashboard) are Thai only; the patient portal and the public pages keep the visitor's
    // own choice. Keyed on the role too, so signing out or in as someone else on the same page is followed.
    useEffect(() => {
        if (isManagementPage) {
            enterDashboardArea(role)?.catch(() => {});
        } else {
            leaveThaiOnlyArea();
        }
    }, [isManagementPage, role]);

    // index.html marks <html> before first paint when a session is stored, which hides the prerendered
    // "log in" link (see index.css) until this component shows the account menu in its place.
    useEffect(() => {
        document.documentElement.classList.toggle('has-session', isAuthenticated);
    }, [isAuthenticated]);

    useEffect(() => {
        if (appShell) return undefined;
        const handleScroll = () => setScrolled(window.scrollY > 20);
        handleScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, [appShell]);

    // While the mobile menu is open: Escape closes it, the page behind does not scroll,
    // and it closes when the window grows to the desktop layout
    useEffect(() => {
        if (!isMobileMenuOpen) return undefined;
        const handleEscape = (e) => {
            if (e.key === 'Escape') setMobileMenuPath(null);
        };
        const desktop = window.matchMedia?.('(min-width: 1024px)');
        const handleDesktop = (e) => {
            if (e.matches) setMobileMenuPath(null);
        };
        document.addEventListener('keydown', handleEscape);
        document.body.classList.add('overflow-hidden');
        desktop?.addEventListener?.('change', handleDesktop);
        return () => {
            document.removeEventListener('keydown', handleEscape);
            document.body.classList.remove('overflow-hidden');
            desktop?.removeEventListener?.('change', handleDesktop);
        };
    }, [isMobileMenuOpen]);

    // Tabbing out of the header closes the mobile menu, so keyboard focus never sits behind it
    const handleHeaderBlur = (event) => {
        if (isMobileMenuOpen && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
            setMobileMenuPath(null);
        }
    };

    const targetLanguage = i18n.language === 'en' ? 'th' : 'en';
    // On public pages the other language has its own URL, so the toggle is a real link to this page
    // there (crawlable, shareable, works without JavaScript). Elsewhere (login, unknown paths) it is a button.
    const neutralPath = stripLanguagePrefix(location.pathname);
    const otherLanguageHref = (() => {
        const rest = `${location.search}${location.hash}`;
        if (targetLanguage === 'th') return hasEnglishPrefix(location.pathname) ? `${neutralPath}${rest}` : null;
        return isPublicPath(location.pathname) ? `${localizePath(neutralPath, 'en')}${rest}` : null;
    })();
    const languageParts = isPatientPortal ? PORTAL_PARTS : PUBLIC_PARTS;
    const toggleLanguage = () => {
        // A failed download leaves the page in the current language; the next click tries again
        Promise.resolve(switchLanguage(targetLanguage, languageParts)).catch(() => {});
    };
    const prefetchLanguage = () => {
        if (!isLocaleLoaded(targetLanguage, languageParts)) loadLocale(targetLanguage, languageParts).catch(() => {});
    };
    // The target language's strings are normally fetched on hover/focus. If they are not here yet,
    // wait for them before navigating so the new page never renders translation keys.
    const handleLanguageLinkClick = (event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (isLocaleLoaded(targetLanguage)) return;
        event.preventDefault();
        loadLocale(targetLanguage)
            .then(() => navigate(otherLanguageHref))
            .catch(() => navigate(otherLanguageHref));
    };

    const handleLogout = async () => {
        await logout();
        navigate('/', { replace: true });
    };

    const dashboardLink = getDashboardPath(user?.role);
    // Patients land on "My Account", not a dashboard
    const dashboardLabel = user?.role === 'patient' ? t('patientDashboard.pageTitle') : t('dashboard.title');
    const displayName = getDisplayName(user);

    const navLinkClass = ({ isActive }) =>
        isActive
            ? `bg-brand-light text-brand-dark px-3 xl:px-4 py-2 rounded-lg font-medium font-prompt transition-colors ${FOCUS_RING}`
            : `text-brand-dark hover:text-brand px-3 xl:px-4 py-2 rounded-lg transition-colors font-prompt font-medium ${FOCUS_RING}`;

    const mobileNavLinkClass = ({ isActive }) =>
        isActive
            ? `block px-4 py-3 rounded-lg text-base font-medium text-brand-dark bg-brand-light font-prompt ${FOCUS_RING}`
            : `block px-4 py-3 rounded-lg text-base font-medium text-brand-dark hover:bg-brand-light/50 font-prompt ${FOCUS_RING}`;

    const languageLabel = targetLanguage === 'th' ? t('header.switchToThai') : t('header.switchToEnglish');
    // Language choice is offered on public pages and in the patient portal; staff screens are Thai only
    const showLanguageToggle = !isManagementPage || isPatientPortal;
    const showBookingButton = !appShell && (!isAuthenticated || user.role === 'patient');

    const languageToggleClass = (extraClasses) =>
        `inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg text-brand-dark hover:bg-brand-light/50 font-medium font-prompt transition-colors ${FOCUS_RING} ${extraClasses}`;
    const languageToggleContent = (
        <>
            <Globe className="h-5 w-5 text-brand" aria-hidden="true" />
            <span lang={targetLanguage}>{LANGUAGE_NAMES[targetLanguage]}</span>
        </>
    );

    const languageToggle = (extraClasses) =>
        otherLanguageHref ? (
            <RouterLink
                to={otherLanguageHref}
                hrefLang={targetLanguage}
                aria-label={languageLabel}
                onClick={handleLanguageLinkClick}
                onPointerEnter={prefetchLanguage}
                onFocus={prefetchLanguage}
                onTouchStart={prefetchLanguage}
                className={languageToggleClass(extraClasses)}
            >
                {languageToggleContent}
            </RouterLink>
        ) : (
            <button
                type="button"
                onClick={toggleLanguage}
                aria-label={languageLabel}
                onPointerEnter={prefetchLanguage}
                onFocus={prefetchLanguage}
                onTouchStart={prefetchLanguage}
                className={languageToggleClass(extraClasses)}
            >
                {languageToggleContent}
            </button>
        );

    const menuItemClass = `flex items-center gap-2 w-full min-h-[44px] px-4 py-2 text-sm text-brand-dark data-[focus]:bg-brand-light/50 hover:bg-brand-light/50 transition-colors focus:outline-none`;

    const profileMenu = isAuthenticated && (
        <Menu as="div" className="relative">
            <MenuButton
                aria-label={t('header.profileMenu')}
                className={`flex items-center gap-2 min-h-[44px] bg-white border border-brand-light text-brand-dark px-2 sm:px-3 py-1.5 rounded-lg font-medium font-prompt hover:bg-brand-light/50 transition-colors ${FOCUS_RING}`}
            >
                <span className="w-8 h-8 rounded-full bg-brand-light flex items-center justify-center text-brand">
                    <User className="h-5 w-5" aria-hidden="true" />
                </span>
                <span
                    className={`max-w-[160px] truncate ${appShell ? 'hidden sm:inline' : isManagementPage ? '' : 'hidden xl:inline'}`}
                >
                    {displayName}
                </span>
            </MenuButton>

            <MenuItems className="absolute right-0 mt-2 w-60 bg-white rounded-lg shadow-soft border border-brand-light py-1 z-50 focus:outline-none">
                <div className="px-4 py-3 border-b border-brand-light">
                    <p className="text-sm font-medium text-brand-dark truncate">{displayName}</p>
                    <p className="text-xs text-text-secondary truncate">{t(`roles.${user.role}`, user.role)}</p>
                </div>
                <MenuItem>
                    <Link to={dashboardLink} className={menuItemClass}>
                        <LayoutDashboard className="h-4 w-4 text-brand" aria-hidden="true" />
                        {dashboardLabel}
                    </Link>
                </MenuItem>
                <MenuItem>
                    <button type="button" onClick={handleLogout} className={menuItemClass}>
                        <LogOut className="h-4 w-4 text-brand" aria-hidden="true" />
                        {t('header.logout')}
                    </button>
                </MenuItem>
            </MenuItems>
        </Menu>
    );

    // The bar keeps one height. It is sticky (in the page flow), so a padding change on scroll moved the
    // content under it, which moved the scroll position back across the threshold: the bar flickered.
    const headerClass = appShell
        ? 'sticky top-0 z-50 h-16 flex items-center bg-white border-b border-brand-light'
        : `sticky top-0 z-50 py-3 transition-[background-color,box-shadow] duration-300 motion-reduce:transition-none ${scrolled || isMobileMenuOpen ? 'bg-white shadow-soft' : 'bg-transparent'}`;

    return (
        <header className={headerClass} onBlur={handleHeaderBlur}>
            <div className={appShell ? 'w-full px-4 sm:px-6' : isManagementPage ? 'w-full px-6' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8'}>
                <div className="flex justify-between items-center gap-4">
                    {/* Logo Section */}
                    <div className="flex-shrink-0 flex items-center">
                        <Link to="/" className={`flex items-center group rounded-lg ${FOCUS_RING}`}>
                            <img
                                src={`${import.meta.env.BASE_URL}img/paradise-logo.png`}
                                alt="Paradise Dental Clinic"
                                width="500"
                                height="167"
                                className={appShell ? 'h-10 w-auto' : 'h-[53px] w-auto'}
                            />
                        </Link>
                    </div>

                    {/* Desktop Navigation */}
                    {!isManagementPage && (
                        <nav className="hidden lg:flex items-center space-x-1">
                            <NavLink to="/" end className={navLinkClass}>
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

                    {appShell ? (
                        <div className="flex items-center gap-2">
                            {showLanguageToggle && languageToggle('text-sm')}
                            {profileMenu}
                        </div>
                    ) : (
                        <>
                            {/* Desktop Action Buttons */}
                            <div className="hidden lg:flex items-center space-x-2 xl:space-x-4">
                                {showLanguageToggle && languageToggle('')}

                                {isAuthenticated ? (
                                    profileMenu
                                ) : (
                                    <Link to="/login" className={`session-guest-only flex items-center gap-2 text-brand-dark font-medium font-prompt px-3 py-2 rounded-lg hover:bg-brand-light/50 transition-colors ${FOCUS_RING}`}>
                                        <LogIn className="h-5 w-5" aria-hidden="true" />
                                        <span>{t('header.login')}</span>
                                    </Link>
                                )}

                                {showBookingButton && (
                                    <Link
                                        to="/booking"
                                        className={`flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-lg font-prompt font-semibold hover:bg-brand-dark transition-colors shadow-soft ${FOCUS_RING} focus-visible:ring-offset-2`}
                                    >
                                        <Calendar className="h-5 w-5" aria-hidden="true" />
                                        <span>{t('header.bookAppointment')}</span>
                                    </Link>
                                )}
                            </div>

                            {/* Mobile Menu Button */}
                            <div className="flex items-center lg:hidden gap-2">
                                {showLanguageToggle && languageToggle('text-sm')}

                                <button
                                    onClick={() => setMobileMenuOpen(!isMobileMenuOpen)}
                                    type="button"
                                    className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-brand-dark hover:text-brand p-2 rounded-lg transition-colors ${FOCUS_RING}`}
                                    aria-expanded={isMobileMenuOpen}
                                    aria-controls="mobile-navigation"
                                    aria-label={t('header.toggleMenu')}
                                >
                                    {isMobileMenuOpen ? (
                                        <X className="h-8 w-8" aria-hidden="true" />
                                    ) : (
                                        <MenuIcon className="h-8 w-8" aria-hidden="true" />
                                    )}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* Mobile Navigation Menu */}
            {!appShell && (
                <div
                    id="mobile-navigation"
                    className={`lg:hidden bg-white border-t border-brand-light transition-all duration-300 ease-in-out motion-reduce:transition-none ${isMobileMenuOpen ? 'max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain opacity-100' : 'max-h-0 overflow-hidden opacity-0 invisible'
                        }`}
                >
                    <div className="px-4 pt-4 pb-6 space-y-2">
                        {!isManagementPage && (
                            <>
                                <NavLink to="/" end onClick={() => setMobileMenuOpen(false)} className={mobileNavLinkClass}>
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
                                    <p className="px-4 text-sm text-text-secondary truncate">
                                        {t('dashboardLayout.signedInAs', { name: displayName })}
                                    </p>
                                    <Link
                                        to={dashboardLink}
                                        onClick={() => setMobileMenuOpen(false)}
                                        className={`flex items-center justify-center gap-2 w-full min-h-[44px] text-brand-dark font-medium font-prompt py-3 rounded-lg hover:bg-brand-light/50 active:bg-brand-light transition-colors ${FOCUS_RING} focus-visible:ring-inset`}
                                    >
                                        <LayoutDashboard className="h-5 w-5 text-brand" aria-hidden="true" />
                                        <span>{dashboardLabel}</span>
                                    </Link>
                                    <button
                                        type="button"
                                        onClick={handleLogout}
                                        className={`flex items-center justify-center gap-2 w-full min-h-[44px] text-brand-dark font-medium font-prompt py-3 rounded-lg hover:bg-brand-light/50 active:bg-brand-light transition-colors ${FOCUS_RING} focus-visible:ring-inset`}
                                    >
                                        <LogOut className="h-5 w-5 text-brand" aria-hidden="true" />
                                        <span>{t('header.logout')}</span>
                                    </button>
                                </>
                            ) : (
                                <Link
                                    to="/login"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className={`flex items-center justify-center gap-2 w-full min-h-[44px] text-brand-dark font-medium font-prompt py-3 rounded-lg hover:bg-brand-light/50 active:bg-brand-light transition-colors ${FOCUS_RING} focus-visible:ring-inset`}
                                >
                                    <LogIn className="h-5 w-5" aria-hidden="true" />
                                    <span>{t('header.login')}</span>
                                </Link>
                            )}

                            {showBookingButton && (
                                <Link
                                    to="/booking"
                                    onClick={() => setMobileMenuOpen(false)}
                                    className={`flex items-center justify-center gap-2 w-full bg-brand text-white py-3.5 rounded-lg font-prompt font-semibold hover:bg-brand-dark transition-colors shadow-soft ${FOCUS_RING} focus-visible:ring-offset-2`}
                                >
                                    <Calendar className="h-5 w-5" aria-hidden="true" />
                                    <span>{t('header.bookAppointment')}</span>
                                </Link>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </header>
    );
};

export default Header;
