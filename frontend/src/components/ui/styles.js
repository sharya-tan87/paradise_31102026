/**
 * Shared Tailwind class strings for clinical dashboard forms and actions.
 * Brand palette only: white surfaces, brand-light borders on containers, brand borders on
 * controls (inputs and secondary buttons need 3:1 contrast against white), brand / brand-dark actions,
 * text-body copy; status-* tokens are reserved for validation and destructive actions.
 */

const BUTTON_BASE =
    'inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg transition-colors ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ' +
    'disabled:opacity-60 disabled:cursor-not-allowed';

export const BUTTON_PRIMARY = `${BUTTON_BASE} font-semibold bg-brand text-white hover:bg-brand-dark`;

export const BUTTON_SECONDARY = `${BUTTON_BASE} font-medium bg-white border border-brand text-brand-dark hover:bg-brand-light`;

export const BUTTON_DANGER = `${BUTTON_BASE} font-medium bg-white border border-status-danger text-status-danger hover:bg-status-danger hover:text-white`;

export const ICON_BUTTON =
    'inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-brand transition-colors ' +
    'hover:bg-brand-light hover:text-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ' +
    'disabled:opacity-60 disabled:cursor-not-allowed';

/**
 * Text input, select and textarea. Contrast on white: placeholder body/75 is 4.98:1 (typed text is
 * body, 10.35:1, so the two stay distinct); on focus the border and a 2px ring both turn brand-dark
 * (9.13:1), so the focused field is unmistakable on every form.
 */
export const INPUT =
    'block w-full min-h-[44px] rounded-lg border border-brand bg-white px-3 py-2.5 text-base text-body ' +
    'placeholder:text-body/75 outline-none transition-colors focus:border-brand-dark focus:ring-2 focus:ring-brand-dark ' +
    'disabled:bg-brand-light/30 disabled:cursor-not-allowed';

/** Added after INPUT on a field with an error; the danger colour wins over INPUT's border and focus ring. */
export const INPUT_INVALID = 'border-status-danger focus:border-status-danger focus:ring-status-danger';

export const LABEL = 'block text-sm font-medium text-body mb-1';

export const FIELD_ERROR = 'mt-1 text-sm text-status-danger';

export const CARD = 'bg-white border border-brand-light rounded-xl shadow-soft';

export const SECTION_TITLE = 'text-lg font-semibold leading-[1.4] text-brand-dark flex items-center gap-2';

/** Page heading (h1) of an app screen. */
export const PAGE_TITLE = 'text-2xl sm:text-3xl font-semibold leading-[1.4] text-brand-dark';

/** Dialog heading; used by ui/Modal. */
export const MODAL_TITLE = 'text-xl font-semibold leading-[1.4] text-brand-dark';
