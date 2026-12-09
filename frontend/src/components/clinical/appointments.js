import businessConfig from '../../config/business';

// Service lists and labels: see utils/useBookableServices.js (managed services, with the fixed
// types in config/business.js as the fallback).

export const CLINIC_OPEN = businessConfig.businessHours.open;
export const CLINIC_CLOSE = businessConfig.businessHours.close;

export const DEFAULT_APPOINTMENT_MINUTES = 60;

/**
 * Brand theme for FullCalendar: its CSS variables are overridden on the wrapper,
 * the remaining selectors need `!` because FullCalendar injects its stylesheet at runtime.
 */
export const CALENDAR_THEME_CLASSES = [
    '[--fc-border-color:theme(colors.brand.light)]',
    '[--fc-page-bg-color:theme(colors.white)]',
    '[--fc-neutral-bg-color:theme(colors.white)]',
    '[--fc-now-indicator-color:theme(colors.brand.dark)]',
    '[--fc-button-text-color:theme(colors.white)]',
    '[--fc-button-bg-color:theme(colors.brand.DEFAULT)]',
    '[--fc-button-border-color:theme(colors.brand.DEFAULT)]',
    '[--fc-button-hover-bg-color:theme(colors.brand.dark)]',
    '[--fc-button-hover-border-color:theme(colors.brand.dark)]',
    '[--fc-button-active-bg-color:theme(colors.brand.dark)]',
    '[--fc-button-active-border-color:theme(colors.brand.dark)]',
    '[--fc-event-bg-color:theme(colors.brand.DEFAULT)]',
    '[--fc-event-border-color:theme(colors.brand.DEFAULT)]',
    '[&_.fc-toolbar]:!flex-wrap',
    '[&_.fc-toolbar]:gap-3',
    '[&_.fc-toolbar-title]:!text-xl',
    '[&_.fc-toolbar-title]:!font-medium',
    '[&_.fc-toolbar-title]:!tracking-tight',
    '[&_.fc-toolbar-title]:!text-brand-dark',
    // Toolbar buttons stand alone like the app's other buttons: FullCalendar joins
    // comma-grouped buttons (prev,next / month,week,day) with a -1px overlap, so the
    // group gets a gap instead and every button keeps its own rounded corners.
    '[&_.fc-button-group]:gap-2',
    '[&_.fc-button-group>.fc-button]:!m-0',
    '[&_.fc-button]:!rounded-lg',
    '[&_.fc-button]:!font-medium',
    '[&_.fc-button]:!min-h-[44px]',
    '[&_.fc-button]:!min-w-[44px]',
    // Same focus treatment as BUTTON_BASE: brand ring on keyboard focus only.
    '[&_.fc-button:focus:not(:focus-visible)]:!shadow-none',
    '[&_.fc-button:focus-visible]:!ring-2',
    '[&_.fc-button:focus-visible]:!ring-brand',
    '[&_.fc-button:focus-visible]:!ring-offset-2',
    // Disabled "today" (already viewing today): muted light-blue chip, still readable.
    '[&_.fc-button:disabled]:!opacity-100',
    '[&_.fc-button:disabled]:!bg-brand-light',
    '[&_.fc-button:disabled]:!border-brand-light',
    '[&_.fc-button:disabled]:!text-brand',
    '[&_.fc-button:disabled]:!cursor-not-allowed',
    '[&_.fc-col-header-cell]:!bg-brand-light',
    '[&_.fc-col-header-cell]:!py-2',
    '[&_.fc-col-header-cell]:!text-brand-dark',
    '[&_.fc-col-header-cell]:!font-medium',
    '[&_.fc-day-today]:!bg-brand-light/30',
    '[&_.fc-timegrid-slot]:!h-12',
    '[&_.fc-event]:cursor-pointer',
    '[&_.fc-event]:!rounded-md',
    '[&_.fc-event-time]:!font-medium',
].join(' ');
