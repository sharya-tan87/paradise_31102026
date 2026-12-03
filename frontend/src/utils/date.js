const pad = (n) => String(n).padStart(2, '0');

/** Local calendar date as YYYY-MM-DD (no UTC conversion). */
export const toLocalDateString = (date) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const todayLocal = () => toLocalDateString(new Date());
