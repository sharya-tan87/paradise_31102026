import React from 'react';
import { LocalizedLink as Link } from '../../utils/localizedRouting';
import { isAllowedHref } from './blogUtils';

const LINK_CLASS =
    'font-medium text-brand underline underline-offset-4 hover:text-brand-dark rounded-sm ' +
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

/**
 * Renders an article's inline content: an array of strings and
 * { text, bold?, href? } parts. Links are only rendered for the internal paths
 * the blog allows; any other href is dropped and the text stays plain.
 */
const InlineContent = ({ content }) => {
    const parts = typeof content === 'string' ? [content] : Array.isArray(content) ? content : [];

    return parts.map((part, index) => {
        if (typeof part === 'string') return <React.Fragment key={index}>{part}</React.Fragment>;
        if (!part || typeof part.text !== 'string') return null;

        const text = part.bold ? <strong className="font-semibold text-brand-dark">{part.text}</strong> : part.text;

        if (isAllowedHref(part.href)) {
            return (
                <Link key={index} to={part.href} className={LINK_CLASS}>
                    {text}
                </Link>
            );
        }
        return <React.Fragment key={index}>{text}</React.Fragment>;
    });
};

export default InlineContent;
