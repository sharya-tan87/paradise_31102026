import React from 'react';
import { LABEL } from './styles';

/**
 * Form field label with an optional required marker.
 *   htmlFor    id of the field it labels
 *   required   shows a "*" after the text. The marker is aria-hidden: mark the field itself
 *              `required` / `aria-required` so screen readers announce it.
 *   className  extra classes appended to the shared LABEL style
 */
const FieldLabel = ({ htmlFor, required = false, className = '', children }) => (
    <label htmlFor={htmlFor} className={className ? `${LABEL} ${className}` : LABEL}>
        {children}
        {required && (
            <span className="ml-0.5 text-status-danger" aria-hidden="true">
                *
            </span>
        )}
    </label>
);

export default FieldLabel;
