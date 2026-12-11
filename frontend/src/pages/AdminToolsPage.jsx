import { CLINIC_TIME_ZONE } from '../utils/date';
import React, { useState, useEffect, useCallback } from 'react';
import {
    Users, Plus, Search, Edit, UserX, UserCheck, Trash2, Shield, Loader2, CheckCircle, XCircle,
    Stethoscope, KeyRound, Copy, Lock, LockOpen, MoreHorizontal
} from 'lucide-react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import DashboardLayout from '../components/DashboardLayout';
import UserFormModal from '../components/UserFormModal';
import DentistProfileModal from '../components/DentistProfileModal';
import Modal from '../components/ui/Modal';
import ErrorNotice from '../components/ui/ErrorNotice';
import {
    BUTTON_DANGER, BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, ICON_BUTTON, INPUT, LABEL
} from '../components/ui/styles';
import {
    getAdminUsers, createAdminUser, updateAdminUser, deactivateAdminUser, activateAdminUser,
    deleteAdminUser, resetAdminUserPassword, unlockAdminUser, updateStoredUser
} from '../services/api';
import useSession from '../utils/useSession';

const ALL_ROLES = ['admin', 'manager', 'dentist', 'staff', 'patient'];

// User-administration policy: a manager manages staff/dentist/patient accounts, an admin manages everyone.
const MANAGEABLE_ROLES = {
    admin: ALL_ROLES,
    manager: ['dentist', 'staff', 'patient']
};

const ROLE_BADGE_CLASS = {
    admin: 'bg-brand-dark text-white border-brand-dark',
    manager: 'bg-brand text-white border-brand',
    dentist: 'bg-white text-brand border-brand',
    staff: 'bg-brand-light text-brand-dark border-brand-light',
    patient: 'bg-white text-body border-brand-light'
};

const EMPTY_FILTERS = { search: '', role: 'all' };
const SUCCESS_MESSAGE_KEYS = {
    deactivate: 'adminTools.messages.deactivated',
    activate: 'adminTools.messages.activated',
    unlock: 'adminTools.messages.unlocked',
    delete: 'adminTools.messages.deleted'
};
const CLOSED_CONFIRM = { type: '', user: null };

const toError = (error, fallback) => ({ message: error.message || fallback, details: error.details });

// Row overflow menu (Headless UI Menu): text-labelled items, 44px rows, delete last in danger colours.
const MENU_ITEM_BASE = 'flex w-full min-h-[44px] items-center gap-3 px-4 py-2 text-left text-sm font-medium transition-colors focus:outline-none';
const MENU_ITEM = `${MENU_ITEM_BASE} text-brand-dark data-[focus]:bg-brand-light`;
const MENU_ITEM_DANGER = `${MENU_ITEM_BASE} text-status-danger border-t border-brand-light data-[focus]:bg-status-danger data-[focus]:text-white`;

// The server sends `lockedUntil` only while a login lockout is still running.
const isLocked = (user) => Boolean(user.lockedUntil) && new Date(user.lockedUntil) > new Date();

const displayName = (user) => `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.username;

const AdminToolsPage = () => {
    const { t, i18n } = useTranslation();
    const currentUser = useSession();
    const manageableRoles = MANAGEABLE_ROLES[currentUser?.role] || [];
    const isAdmin = currentUser?.role === 'admin';

    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
    const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
    const [notice, setNotice] = useState('');

    const [formModal, setFormModal] = useState({ open: false, user: null });
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);

    const [confirm, setConfirm] = useState(CLOSED_CONFIRM); // type: deactivate | activate | unlock | delete | reset
    const [confirmError, setConfirmError] = useState(null);
    const [isConfirming, setIsConfirming] = useState(false);
    const [temporaryPassword, setTemporaryPassword] = useState('');
    const [copied, setCopied] = useState(false);

    const [dentistProfileUser, setDentistProfileUser] = useState(null);

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const params = {};
            if (appliedFilters.role !== 'all') params.role = appliedFilters.role;
            if (appliedFilters.search.trim()) params.search = appliedFilters.search.trim();
            const res = await getAdminUsers(params);
            setUsers(Array.isArray(res) ? res : []);
        } catch (error) {
            setUsers([]);
            setLoadError(error.message || t('adminTools.errors.loadFailed'));
        } finally {
            setLoading(false);
        }
    }, [appliedFilters, t]);

    useEffect(() => {
        fetchUsers();
    }, [fetchUsers]);

    useEffect(() => {
        if (!notice) return undefined;
        const timer = setTimeout(() => setNotice(''), 5000);
        return () => clearTimeout(timer);
    }, [notice]);

    const isSelf = (user) => user.id === currentUser?.id;
    const canManage = (user) => manageableRoles.includes(user.role);

    const applyFilters = (e) => {
        e.preventDefault();
        setAppliedFilters({ ...draftFilters });
    };

    const openForm = (user = null) => {
        setSaveError(null);
        setFormModal({ open: true, user });
    };

    const closeForm = () => setFormModal({ open: false, user: null });

    const handleFormSubmit = async (data) => {
        const editing = formModal.user;
        setIsSaving(true);
        setSaveError(null);
        try {
            if (editing?.id) {
                const updated = await updateAdminUser(editing.id, data);
                // Keep the header and dashboard showing the new name/email after editing one's own account
                if (isSelf(editing)) {
                    updateStoredUser({
                        email: updated?.email ?? data.email,
                        firstName: updated?.firstName ?? data.firstName,
                        lastName: updated?.lastName ?? data.lastName
                    });
                }
                setNotice(t('adminTools.messages.updated', { username: editing.username }));
            } else {
                await createAdminUser(data);
                setNotice(t('adminTools.messages.created', { username: data.username }));
            }
            closeForm();
            fetchUsers();
        } catch (error) {
            setSaveError(toError(error, t('adminTools.errors.saveFailed')));
        } finally {
            setIsSaving(false);
        }
    };

    const openConfirm = (type, user) => {
        setConfirmError(null);
        setTemporaryPassword('');
        setCopied(false);
        setConfirm({ type, user });
    };

    const closeConfirm = () => {
        // A password reset also lifts a login lockout, so the list is stale once one was generated
        if (temporaryPassword) fetchUsers();
        setConfirm(CLOSED_CONFIRM);
        setTemporaryPassword('');
        setCopied(false);
    };

    const runConfirmedAction = async () => {
        const { type, user } = confirm;
        setIsConfirming(true);
        setConfirmError(null);
        try {
            if (type === 'reset') {
                const res = await resetAdminUserPassword(user.id);
                setTemporaryPassword(res.temporaryPassword);
                return;
            }
            if (type === 'deactivate') await deactivateAdminUser(user.id);
            if (type === 'activate') await activateAdminUser(user.id);
            if (type === 'unlock') await unlockAdminUser(user.id);
            if (type === 'delete') await deleteAdminUser(user.id);
            setNotice(t(SUCCESS_MESSAGE_KEYS[type], { username: user.username }));
            setConfirm(CLOSED_CONFIRM);
            fetchUsers();
        } catch (error) {
            setConfirmError(toError(error, t('adminTools.errors.actionFailed')));
        } finally {
            setIsConfirming(false);
        }
    };

    const copyTemporaryPassword = async () => {
        try {
            await navigator.clipboard.writeText(temporaryPassword);
            setCopied(true);
        } catch {
            setConfirmError({ message: t('adminTools.resetPassword.copyFailed') });
        }
    };

    const renderRoleBadge = (role) => (
        <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${ROLE_BADGE_CLASS[role] || ROLE_BADGE_CLASS.patient}`}>
            {t(`staffDashboard.role.${role}`, { defaultValue: role })}
        </span>
    );

    const lockedUntilLabel = (user) => new Date(user.lockedUntil).toLocaleTimeString(
        i18n.language === 'th' ? 'th-TH' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: CLINIC_TIME_ZONE }
    );

    const renderStatus = (user) => (
        <div className="space-y-1">
            <span className={`flex items-center gap-1.5 whitespace-nowrap text-sm font-medium ${user.active ? 'text-status-success' : 'text-status-danger'}`}>
                {user.active ? <CheckCircle size={16} aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
                {user.active ? t('adminTools.status.active') : t('adminTools.status.inactive')}
            </span>
            {isLocked(user) && (
                <span className="flex items-center gap-1.5 text-sm font-medium text-status-warning" title={t('adminTools.status.lockedHint')}>
                    <Lock size={16} aria-hidden="true" />
                    {t('adminTools.status.locked', { time: lockedUntilLabel(user) })}
                </span>
            )}
        </div>
    );

    const renderActions = (user) => {
        if (!canManage(user)) {
            return <span className="text-sm text-body/80">{t('adminTools.table.noAccess')}</span>;
        }
        const self = isSelf(user);
        const editLabel = t('adminTools.actions.edit');
        // Everything but Edit goes in the "More actions" menu; delete stays last.
        const moreActions = [
            // Managers and owners who also practise as dentists can hold a dentist profile too.
            ['dentist', 'manager', 'admin'].includes(user.role) && {
                key: 'profile', label: t('dentistProfile.editProfile'), icon: <Stethoscope size={18} aria-hidden="true" />, onClick: () => setDentistProfileUser(user)
            },
            !self && {
                key: 'reset', label: t('adminTools.actions.resetPassword'), icon: <KeyRound size={18} aria-hidden="true" />, onClick: () => openConfirm('reset', user)
            },
            // Lifting a lockout directly is admin only on the server; a manager resets the password instead.
            !self && isAdmin && isLocked(user) && {
                key: 'unlock', label: t('adminTools.actions.unlock'), icon: <LockOpen size={18} aria-hidden="true" />, onClick: () => openConfirm('unlock', user)
            },
            !self && (user.active
                ? { key: 'deactivate', label: t('adminTools.actions.deactivate'), icon: <UserX size={18} aria-hidden="true" />, onClick: () => openConfirm('deactivate', user) }
                : { key: 'activate', label: t('adminTools.actions.activate'), icon: <UserCheck size={18} aria-hidden="true" />, onClick: () => openConfirm('activate', user) }),
            !self && isAdmin && {
                key: 'delete', label: t('adminTools.actions.delete'), icon: <Trash2 size={18} aria-hidden="true" />, onClick: () => openConfirm('delete', user), danger: true
            }
        ].filter(Boolean);

        return (
            <div className="flex flex-nowrap items-center justify-end gap-1">
                <button
                    type="button"
                    onClick={() => openForm(user)}
                    className={ICON_BUTTON}
                    aria-label={`${editLabel}: ${user.username}`}
                    title={editLabel}
                >
                    <Edit size={18} aria-hidden="true" />
                </button>
                {moreActions.length > 0 && (
                    <Menu>
                        <MenuButton
                            className={`${ICON_BUTTON} data-[open]:bg-brand-light`}
                            aria-label={`${t('adminTools.actions.more')}: ${user.username}`}
                            title={t('adminTools.actions.more')}
                        >
                            <MoreHorizontal size={18} aria-hidden="true" />
                        </MenuButton>
                        <MenuItems
                            anchor="bottom end"
                            className="z-40 min-w-[14rem] overflow-hidden rounded-xl border border-brand-light bg-white py-1 shadow-soft [--anchor-gap:4px] focus:outline-none"
                        >
                            {moreActions.map(action => (
                                <MenuItem key={action.key}>
                                    <button
                                        type="button"
                                        onClick={action.onClick}
                                        className={action.danger ? MENU_ITEM_DANGER : MENU_ITEM}
                                        aria-label={`${action.label}: ${user.username}`}
                                    >
                                        {action.icon}
                                        <span>{action.label}</span>
                                    </button>
                                </MenuItem>
                            ))}
                        </MenuItems>
                    </Menu>
                )}
            </div>
        );
    };

    const confirmUser = confirm.user;
    const confirmTitles = {
        deactivate: t('adminTools.modal.deactivateTitle'),
        activate: t('adminTools.modal.activateTitle'),
        unlock: t('adminTools.modal.unlockTitle'),
        delete: t('adminTools.modal.deleteTitle'),
        reset: t('adminTools.resetPassword.title')
    };
    const confirmTexts = {
        deactivate: t('adminTools.modal.confirmDeactivate', { username: confirmUser?.username }),
        activate: t('adminTools.modal.confirmActivate', { username: confirmUser?.username }),
        unlock: t('adminTools.modal.confirmUnlock', { username: confirmUser?.username }),
        delete: t('adminTools.modal.confirmDelete', { username: confirmUser?.username }),
        reset: t('adminTools.resetPassword.confirm', { username: confirmUser?.username })
    };
    const confirmButtonLabels = {
        deactivate: t('adminTools.modal.deactivate'),
        activate: t('adminTools.modal.activate'),
        unlock: t('adminTools.modal.unlock'),
        delete: t('adminTools.modal.delete'),
        reset: t('adminTools.resetPassword.generate')
    };
    const isDestructive = confirm.type === 'delete' || confirm.type === 'deactivate';

    const confirmFooter = temporaryPassword ? (
        <button type="button" onClick={closeConfirm} className={BUTTON_PRIMARY}>{t('adminTools.resetPassword.done')}</button>
    ) : (
        <>
            <button type="button" onClick={closeConfirm} className={BUTTON_SECONDARY}>{t('adminTools.modal.cancel')}</button>
            <button type="button" onClick={runConfirmedAction} disabled={isConfirming} className={isDestructive ? BUTTON_DANGER : BUTTON_PRIMARY}>
                {isConfirming && <Loader2 className="animate-spin" size={18} aria-hidden="true" />}
                {confirmButtonLabels[confirm.type]}
            </button>
        </>
    );

    return (
        <DashboardLayout title={t('adminTools.title')}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                    <h1 className="text-2xl sm:text-3xl font-semibold leading-[1.4] text-brand-dark flex items-center gap-3">
                        <Shield className="text-brand" aria-hidden="true" />
                        {t('adminTools.title')}
                    </h1>
                    <p className="text-body mt-1">{t('adminTools.subtitle')}</p>
                </div>
                <button type="button" onClick={() => openForm()} className={BUTTON_PRIMARY}>
                    <Plus size={20} aria-hidden="true" />
                    {t('adminTools.addUser')}
                </button>
            </div>

            {/* Always mounted so screen readers hear each new message; only its text changes. */}
            <div
                role="status"
                aria-live="polite"
                className={notice ? 'mb-6 p-4 rounded-lg border border-status-success bg-white text-status-success flex items-center gap-3' : 'sr-only'}
            >
                {notice && (
                    <>
                        <CheckCircle size={20} aria-hidden="true" />
                        {notice}
                    </>
                )}
            </div>

            <form onSubmit={applyFilters} className={`${CARD} p-4 mb-6`}>
                <div className="flex flex-col md:flex-row gap-4 md:items-end">
                    <div className="flex-grow">
                        <label htmlFor="admin-user-search" className={LABEL}>{t('adminTools.filters.search')}</label>
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-brand h-5 w-5" aria-hidden="true" />
                            <input
                                id="admin-user-search"
                                type="search"
                                placeholder={t('adminTools.searchPlaceholder')}
                                value={draftFilters.search}
                                onChange={(e) => setDraftFilters(prev => ({ ...prev, search: e.target.value }))}
                                className={`${INPUT} pl-10`}
                            />
                        </div>
                    </div>
                    <div>
                        <label htmlFor="admin-user-role" className={LABEL}>{t('adminTools.filters.role')}</label>
                        <select
                            id="admin-user-role"
                            value={draftFilters.role}
                            onChange={(e) => setDraftFilters(prev => ({ ...prev, role: e.target.value }))}
                            className={INPUT}
                        >
                            <option value="all">{t('adminTools.roleFilter.all')}</option>
                            {manageableRoles.map(role => (
                                <option key={role} value={role}>{t(`staffDashboard.role.${role}`)}</option>
                            ))}
                        </select>
                    </div>
                    <button type="submit" className={BUTTON_PRIMARY}>{t('adminTools.actions.filter')}</button>
                </div>
            </form>

            {loading ? (
                <div className="flex justify-center py-20" role="status" aria-label={t('adminTools.loading')}>
                    <Loader2 className="h-10 w-10 text-brand animate-spin" aria-hidden="true" />
                </div>
            ) : loadError ? (
                <ErrorNotice error={loadError} onRetry={fetchUsers} />
            ) : users.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-brand-light p-12 text-center">
                    <Users className="h-12 w-12 text-brand mx-auto mb-4" aria-hidden="true" />
                    <h2 className="text-lg font-semibold leading-[1.4] text-brand-dark">{t('adminTools.table.noUsers')}</h2>
                    <p className="text-body mt-1">{t('adminTools.table.noUsersDesc')}</p>
                </div>
            ) : (
                <>
                    <div className={`hidden lg:block ${CARD} overflow-x-auto`}>
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-brand-light text-brand-dark text-sm">
                                    <th scope="col" className="px-4 py-4 font-medium">{t('adminTools.table.user')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium">{t('adminTools.table.email')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium">{t('adminTools.table.role')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium">{t('adminTools.table.status')}</th>
                                    <th scope="col" className="px-4 py-4 font-medium text-right">{t('adminTools.table.actions')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-light">
                                {users.map((user) => (
                                    <tr key={user.id} className="hover:bg-brand-light/30 transition-colors">
                                        <td className="px-4 py-4">
                                            <div className="font-medium text-body">
                                                {user.username}
                                                {isSelf(user) && <span className="ml-2 text-xs text-brand">({t('adminTools.table.you')})</span>}
                                            </div>
                                            <div className="text-sm text-body/80">{displayName(user) !== user.username ? displayName(user) : '-'}</div>
                                        </td>
                                        <td className="px-4 py-4 text-body">{user.email}</td>
                                        <td className="px-4 py-4">{renderRoleBadge(user.role)}</td>
                                        <td className="px-4 py-4">{renderStatus(user)}</td>
                                        <td className="px-4 py-4">{renderActions(user)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <ul className="lg:hidden space-y-4">
                        {users.map((user) => (
                            <li key={user.id} className={`${CARD} p-5`}>
                                <div className="flex justify-between items-start gap-3 mb-3">
                                    <div className="min-w-0">
                                        <h2 className="font-medium text-brand-dark break-words">
                                            {user.username}
                                            {isSelf(user) && <span className="ml-2 text-xs text-brand">({t('adminTools.table.you')})</span>}
                                        </h2>
                                        <p className="text-sm text-body break-words">{user.email}</p>
                                    </div>
                                    {renderRoleBadge(user.role)}
                                </div>
                                <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-brand-light">
                                    {renderStatus(user)}
                                    {renderActions(user)}
                                </div>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <UserFormModal
                isOpen={formModal.open}
                onClose={closeForm}
                onSubmit={handleFormSubmit}
                initialData={formModal.user}
                isLoading={isSaving}
                allowedRoles={manageableRoles}
                isOwnAccount={Boolean(formModal.user && isSelf(formModal.user))}
                error={saveError}
            />

            <Modal
                open={Boolean(confirmUser)}
                onClose={closeConfirm}
                size="sm"
                title={confirmTitles[confirm.type]}
                error={confirmError}
                footer={confirmFooter}
            >
                {temporaryPassword ? (
                    <div className="space-y-4">
                        <p className="text-body">{t('adminTools.resetPassword.newPasswordFor', { username: confirmUser?.username })}</p>
                        <div className="flex items-center gap-2">
                            <code className="flex-grow p-3 rounded-lg border border-brand-light tabular-nums text-lg text-brand-dark break-all select-all">
                                {temporaryPassword}
                            </code>
                            <button
                                type="button"
                                onClick={copyTemporaryPassword}
                                className={`${ICON_BUTTON} border border-brand-light`}
                                aria-label={t('adminTools.resetPassword.copy')}
                                title={t('adminTools.resetPassword.copy')}
                            >
                                <Copy size={20} aria-hidden="true" />
                            </button>
                        </div>
                        {copied && <p role="status" className="text-sm text-status-success">{t('adminTools.resetPassword.copied')}</p>}
                        <p className="text-sm text-status-warning">{t('adminTools.resetPassword.warning')}</p>
                    </div>
                ) : (
                    <p className="text-body">
                        {confirmTexts[confirm.type]}
                        {confirm.type === 'deactivate' && ` ${t('adminTools.modal.deactivateWarning')}`}
                        {confirm.type === 'delete' && ` ${t('adminTools.modal.deleteWarning')}`}
                    </p>
                )}
            </Modal>

            <DentistProfileModal
                isOpen={Boolean(dentistProfileUser)}
                onClose={() => setDentistProfileUser(null)}
                onSaved={() => setNotice(t('adminTools.messages.profileSaved', { username: dentistProfileUser?.username }))}
                userId={dentistProfileUser?.id}
                userName={dentistProfileUser ? displayName(dentistProfileUser) : ''}
            />
        </DashboardLayout>
    );
};

export default AdminToolsPage;
