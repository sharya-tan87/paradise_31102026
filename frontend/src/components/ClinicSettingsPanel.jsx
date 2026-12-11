import React, { useEffect, useState } from 'react';
import { CheckCircle, Loader2, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './ui/Modal';
import ErrorNotice from './ui/ErrorNotice';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, SECTION_TITLE } from './ui/styles';
import { updateClinicSettings } from '../services/api';
import useClinicSettings, { refreshClinicSettings, setClinicSettings } from '../utils/useClinicSettings';
import { TOOTH_NUMBERING_SYSTEMS, toDisplayTooth } from '../utils/toothNumbering';

const prefix = 'serviceManagement.settings';

// Two teeth (stored Universal numbers) whose labels differ clearly between the systems
const PREVIEW_TEETH = [
    { id: 'upperRightCentral', stored: 8 },
    { id: 'lowerLeftFirstMolar', stored: 19 },
];
const EXAMPLE = PREVIEW_TEETH[1];

/**
 * Service Management > Settings: the clinic's tooth numbering system.
 * Everyone who can open the page sees which system is in use; managers and admins (`canEdit`)
 * change it with "Use this system" followed by a confirmation.
 */
const ClinicSettingsPanel = ({ canEdit }) => {
    const { t } = useTranslation();
    const { settings, loading, error: loadError, reload } = useClinicSettings();
    const current = settings.toothNumbering;

    const [pending, setPending] = useState(null); // the system awaiting confirmation
    const [isSaving, setIsSaving] = useState(false);
    const [saveError, setSaveError] = useState(null);
    const [notice, setNotice] = useState(null);

    // Show the stored value on opening, whatever the shared cache holds.
    useEffect(() => {
        refreshClinicSettings();
    }, []);

    useEffect(() => {
        if (!notice) return undefined;
        const timer = setTimeout(() => setNotice(null), 8000);
        return () => clearTimeout(timer);
    }, [notice]);

    const systemName = (system) => t(`toothNumbering.name.${system}`);
    const shortName = (system) => t(`toothNumbering.short.${system}`);

    const closeConfirm = () => {
        if (isSaving) return;
        setPending(null);
        setSaveError(null);
    };

    const confirmChange = async () => {
        setIsSaving(true);
        setSaveError(null);
        try {
            const saved = await updateClinicSettings({ toothNumbering: pending });
            setClinicSettings(saved); // every open screen in this tab switches at once
            setNotice(t(`${prefix}.success`, { system: systemName(saved.toothNumbering) }));
            setPending(null);
        } catch (error) {
            setSaveError({ message: error?.message || t(`${prefix}.error.saveFailed`), details: error?.details });
        } finally {
            setIsSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="flex justify-center py-20" role="status" aria-label={t(`${prefix}.loading`)}>
                <Loader2 className="animate-spin text-brand" size={32} aria-hidden="true" />
            </div>
        );
    }
    // Without the stored value there is nothing trustworthy to show or change.
    if (loadError) {
        return <ErrorNotice error={t(`${prefix}.loadFailed`)} onRetry={reload} />;
    }

    return (
        <section aria-labelledby="tooth-numbering-title">
            {/* Always mounted so screen readers hear the result; only its text changes. */}
            <div
                role="status"
                aria-live="polite"
                className={notice ? 'mb-6 flex items-center gap-3 rounded-lg border border-status-success bg-white p-4 text-status-success' : 'sr-only'}
            >
                {notice && (
                    <>
                        <CheckCircle size={20} aria-hidden="true" />
                        {notice}
                    </>
                )}
            </div>

            <h2 id="tooth-numbering-title" className={SECTION_TITLE}>{t(`${prefix}.title`)}</h2>
            <p className="mt-2 max-w-3xl text-body">{t(`${prefix}.intro`)}</p>
            <p className="mt-3 flex max-w-3xl items-start gap-2 text-sm text-body">
                <ShieldCheck size={20} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                <span>{t(`${prefix}.safety`)} {t(`${prefix}.scope`)}</span>
            </p>

            <ul className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
                {TOOTH_NUMBERING_SYSTEMS.map((system) => {
                    const isCurrent = system === current;
                    return (
                        <li
                            key={system}
                            data-system={system}
                            aria-current={isCurrent ? 'true' : undefined}
                            className={`${CARD} flex flex-col p-6 ${isCurrent ? 'border-brand ring-1 ring-brand' : ''}`}
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <h3 className="text-lg font-semibold text-brand-dark">{systemName(system)}</h3>
                                {isCurrent && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-light px-3 py-1 text-sm font-medium text-brand-dark">
                                        <CheckCircle size={16} aria-hidden="true" />
                                        {t(`${prefix}.current`)}
                                    </span>
                                )}
                            </div>
                            <p className="mt-2 text-sm text-body">{t(`${prefix}.options.${system}.description`)}</p>

                            <div className="mt-4 rounded-lg border border-brand-light p-4">
                                <p className="text-sm font-medium text-brand-dark">{t(`${prefix}.preview.title`)}</p>
                                <dl className="mt-2 space-y-1 text-sm text-body">
                                    {PREVIEW_TEETH.map((tooth) => (
                                        <div key={tooth.id} className="flex items-baseline justify-between gap-3">
                                            <dt>{t(`${prefix}.preview.teeth.${tooth.id}`)}</dt>
                                            <dd className="whitespace-nowrap font-medium text-brand-dark">
                                                {t('toothNumbering.tooth', { number: toDisplayTooth(tooth.stored, system), system: shortName(system) })}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>

                            {canEdit && !isCurrent && (
                                <div className="mt-4 flex flex-1 items-end">
                                    <button
                                        type="button"
                                        onClick={() => setPending(system)}
                                        aria-label={t(`${prefix}.useNamed`, { system: systemName(system) })}
                                        className={BUTTON_PRIMARY}
                                    >
                                        {t(`${prefix}.use`)}
                                    </button>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>

            {!canEdit && <p className="mt-4 text-sm text-body">{t(`${prefix}.readOnly`)}</p>}

            <Modal
                open={pending !== null}
                onClose={closeConfirm}
                title={t(`${prefix}.confirm.title`)}
                error={saveError}
                footer={pending && (
                    <>
                        <button type="button" onClick={closeConfirm} disabled={isSaving} className={BUTTON_SECONDARY}>{t('common.cancel')}</button>
                        <button type="button" onClick={confirmChange} disabled={isSaving} className={BUTTON_PRIMARY}>
                            {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                            {t(`${prefix}.confirm.action`, { system: shortName(pending) })}
                        </button>
                    </>
                )}
            >
                {pending && (
                    <div className="space-y-3 text-body">
                        <p>{t(`${prefix}.confirm.body`, { from: systemName(current), to: systemName(pending) })}</p>
                        <p className="rounded-lg border border-brand-light p-3 font-medium text-brand-dark">
                            {t(`${prefix}.confirm.example`, {
                                tooth: t(`${prefix}.preview.teeth.${EXAMPLE.id}`),
                                from: `${toDisplayTooth(EXAMPLE.stored, current)} (${shortName(current)})`,
                                to: `${toDisplayTooth(EXAMPLE.stored, pending)} (${shortName(pending)})`,
                            })}
                        </p>
                        <p>{t(`${prefix}.confirm.records`)}</p>
                        <p className="text-sm">{t(`${prefix}.confirm.tell`)}</p>
                    </div>
                )}
            </Modal>
        </section>
    );
};

export default ClinicSettingsPanel;
