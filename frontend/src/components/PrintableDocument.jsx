import { createPortal } from 'react-dom';
import './printable-document.css';

/**
 * Renders a print-only copy of `children` directly under <body>. While it is mounted, the print
 * stylesheet hides the rest of the page, so `window.print()` prints just this document with the
 * app's own fonts and Tailwind styles, and long documents flow across pages normally.
 */
const PrintableDocument = ({ children }) => createPortal(
    <div className="printable-document hidden print:block bg-white font-prompt text-body">
        {children}
    </div>,
    document.body
);

export default PrintableDocument;
