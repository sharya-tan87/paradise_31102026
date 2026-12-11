import React from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TOOTH_CHART } from '../../utils/toothNumbering';
import { useToothNumbering } from '../../utils/useClinicSettings';

/**
 * Tooth selector laid out as the mouth is seen when facing the patient:
 *
 *   upper right | upper left        FDI  18 → 11 | 21 → 28      Universal  1 →  8 |  9 → 16
 *   lower right | lower left             48 → 41 | 31 → 38                32 → 25 | 24 → 17
 *
 * `value` / `onChange` always carry STORED numbers (Universal 1-32, ascending). Only the labels
 * follow the clinic's numbering system, which the picker names above the chart, so the form saves
 * the same thing whichever system is on screen.
 */
const ToothPicker = ({ value, onChange }) => {
    const { t } = useTranslation();
    const { system, loading, toothNumber, toothName, formatTeeth } = useToothNumbering();
    const selected = Array.isArray(value) ? value.map(Number) : [];

    // Never offer numbers before the clinic's system is known.
    if (loading) {
        return (
            <div role="status" className="flex items-center gap-2 text-body">
                <Loader2 className="animate-spin text-brand" size={18} aria-hidden="true" />
                {t('toothNumbering.picker.loading')}
            </div>
        );
    }

    const toggle = (stored) => onChange(selected.includes(stored)
        ? selected.filter((item) => item !== stored)
        : [...selected, stored].sort((a, b) => a - b));

    return (
        <div data-tooth-system={system}>
            <p className="mb-1 text-sm font-medium text-brand-dark">
                {t('toothNumbering.picker.system', { system: t(`toothNumbering.name.${system}`) })}
            </p>
            <p className="mb-3 text-sm text-body">{t('toothNumbering.picker.orientation')}</p>

            <div className="space-y-3 md:space-y-0 md:divide-y md:divide-brand-light">
                {TOOTH_CHART.map((row) => (
                    <div key={row.arch} className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-0 md:divide-x md:divide-brand-light">
                        {row.quadrants.map((quadrant) => (
                            <div
                                key={quadrant.id}
                                role="group"
                                aria-label={t(`toothNumbering.picker.quadrants.${quadrant.id}`)}
                                className="md:p-2"
                            >
                                <p className="mb-1 text-xs font-medium text-brand" aria-hidden="true">
                                    {t(`toothNumbering.picker.quadrants.${quadrant.id}`)}
                                </p>
                                <div className="grid grid-cols-8 gap-1">
                                    {quadrant.teeth.map((stored) => {
                                        const isSelected = selected.includes(stored);
                                        return (
                                            <button
                                                key={stored}
                                                type="button"
                                                aria-pressed={isSelected}
                                                aria-label={toothName(stored)}
                                                onClick={() => toggle(stored)}
                                                className={`flex h-11 min-w-0 items-center justify-center rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 disabled:cursor-not-allowed ${isSelected
                                                    ? 'bg-brand text-white'
                                                    : 'border border-brand-light bg-white text-body hover:border-brand'}`}
                                            >
                                                {toothNumber(stored)}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                ))}
            </div>

            <p className="mt-3 text-sm text-body" aria-live="polite">
                {selected.length > 0
                    ? t('toothNumbering.picker.selected', { teeth: formatTeeth(selected) })
                    : t('toothNumbering.picker.noneSelected')}
            </p>
        </div>
    );
};

export default ToothPicker;
