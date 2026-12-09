import React from 'react';
import PatientForm from '../PatientForm';
import usePatientPortalLink from './usePatientPortalLink';

/**
 * Staff edit form for an existing patient record, including the patient-portal account link.
 * Mount it only while the edit dialog is open so the link is read fresh every time.
 */
const PatientEditForm = ({ patient, ...formProps }) => {
    const portalLink = usePatientPortalLink(patient?.hn || null);
    return <PatientForm initialData={patient} portalLink={portalLink} {...formProps} />;
};

export default PatientEditForm;
