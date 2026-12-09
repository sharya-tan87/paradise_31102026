import { useEffect, useState } from 'react';
import { getPatient, getPatientAccounts } from '../../services/api';

const asList = (response) => (Array.isArray(response) ? response : response?.data || []);

const INITIAL = { hn: null, loading: false, userId: undefined, accounts: null };

/**
 * Which login account a patient record is linked to, plus the patient-role accounts staff
 * can choose from. Pass `hn = null` to stay idle.
 *
 * @returns {{
 *   loading: boolean,
 *   userId: string|null|undefined,  linked account id; null = not linked; undefined = unknown (failed)
 *   accounts: object[]|null,        patient-role accounts; null when they could not be loaded
 *   account: object|null            the linked account when it is in `accounts`
 * }}
 */
const usePatientPortalLink = (hn) => {
    const [state, setState] = useState(INITIAL);

    useEffect(() => {
        if (!hn) return undefined;
        let cancelled = false;

        Promise.allSettled([getPatient(hn), getPatientAccounts()]).then(([patientResult, accountsResult]) => {
            if (cancelled) return;
            const patient = patientResult.status === 'fulfilled' ? patientResult.value?.data : undefined;
            setState({
                hn,
                loading: false,
                userId: patient ? patient.userId ?? null : undefined,
                accounts: accountsResult.status === 'fulfilled' ? asList(accountsResult.value) : null,
            });
        });

        return () => {
            cancelled = true;
        };
    }, [hn]);

    if (!hn) return { ...INITIAL, account: null };
    // Until this record's answer arrives (also right after switching to another patient)
    if (state.hn !== hn) return { ...INITIAL, loading: true, account: null };

    const account = state.userId && state.accounts
        ? state.accounts.find((candidate) => candidate.id === state.userId) || null
        : null;
    return { ...state, account };
};

export default usePatientPortalLink;
