import React from 'react';
import { useTranslation } from 'react-i18next';
import usePatientPortalLink from './usePatientPortalLink';

/** Staff view: the login account linked to patient `hn`, as inline text. */
const PortalAccountValue = ({ hn }) => {
    const { t } = useTranslation();
    const { loading, userId, account } = usePatientPortalLink(hn);

    if (loading) return <span>{t('viewPatient.portalLoading')}</span>;
    if (userId === undefined) return <span>{t('viewPatient.notAvailable')}</span>;
    if (!userId) return <span>{t('viewPatient.portalNotLinked')}</span>;
    if (!account) return <span>{t('viewPatient.portalLinked')}</span>;

    const name = [account.firstName, account.lastName].filter(Boolean).join(' ');
    return <span>{[name, account.username, account.email].filter(Boolean).join(' · ')}</span>;
};

export default PortalAccountValue;
