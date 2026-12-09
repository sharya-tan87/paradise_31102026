import { useEffect } from 'react';
import { getPortalMe } from '../../services/api';
import { formatThaiPhone } from '../../utils/phone';

const joinName = (person) => [person?.firstName, person?.lastName].filter(Boolean).join(' ').trim();

/**
 * Booking form values known for a signed-in patient: the linked patient record first,
 * then the login account. The username is never used as a name.
 * @param {{ user?: object, patient?: object|null }} me data of GET /portal/me
 */
export const bookingPrefillValues = (me) => {
    const patient = me?.patient || null;
    const user = me?.user || null;
    const phone = patient?.phone ? formatThaiPhone(String(patient.phone)) : '';
    return {
        name: joinName(patient) || joinName(user),
        phone,
        email: (patient?.email || user?.email || '').trim(),
    };
};

/**
 * Fills name, phone and email on the booking form from the patient's portal profile.
 * Runs only when `enabled` (a signed-in patient); fields the visitor has already typed
 * in are left alone, and a failed request simply leaves the form empty.
 * `form` is the react-hook-form API ({ getValues, setValue }).
 */
const useBookingPrefill = (enabled, { getValues, setValue }) => {
    useEffect(() => {
        if (!enabled) return undefined;
        let cancelled = false;

        getPortalMe()
            .then((response) => {
                if (cancelled) return;
                Object.entries(bookingPrefillValues(response?.data)).forEach(([field, value]) => {
                    if (value && !getValues(field)) {
                        setValue(field, value, { shouldValidate: true });
                    }
                });
            })
            .catch(() => {
                // Prefill is a convenience: the form stays usable and empty
            });

        return () => {
            cancelled = true;
        };
    }, [enabled, getValues, setValue]);
};

export default useBookingPrefill;
