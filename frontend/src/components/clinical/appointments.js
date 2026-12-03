import businessConfig from '../../config/business';

// serviceType values accepted by the backend, shared with the public booking form
export const SERVICE_TYPES = businessConfig.booking.serviceTypes;

export const serviceLabelKey = (value) => SERVICE_TYPES.find((service) => service.value === value)?.labelKey;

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
    '[&_.fc-toolbar-title]:!font-semibold',
    '[&_.fc-toolbar-title]:!text-brand-dark',
    '[&_.fc-button]:!rounded-lg',
    '[&_.fc-button]:!font-medium',
    '[&_.fc-col-header-cell]:!bg-brand-light',
    '[&_.fc-col-header-cell]:!py-2',
    '[&_.fc-col-header-cell]:!text-brand-dark',
    '[&_.fc-day-today]:!bg-brand-light/30',
    '[&_.fc-timegrid-slot]:!h-12',
    '[&_.fc-event]:cursor-pointer',
    '[&_.fc-event]:!rounded-md',
].join(' ');
