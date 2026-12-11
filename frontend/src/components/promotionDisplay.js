import { Gift, Heart, ShieldCheck, Smile, Sparkles, Star } from 'lucide-react';

/**
 * Display helpers shared by the home page's promotion cards and the Website content screen.
 */

// Must match Promotion.ICONS on the server; an unknown value falls back to DEFAULT_PROMOTION_ICON.
export const PROMOTION_ICONS = {
    shield: ShieldCheck,
    star: Star,
    sparkles: Sparkles,
    heart: Heart,
    smile: Smile,
    gift: Gift,
};

export const DEFAULT_PROMOTION_ICON = 'sparkles';

const amountFormatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** "฿2,990" for a positive-or-zero number; null when the promotion has no amount. */
export const formatPromotionAmount = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const amount = Number(value);
    return Number.isFinite(amount) && amount >= 0 ? `฿${amountFormatter.format(amount)}` : null;
};
