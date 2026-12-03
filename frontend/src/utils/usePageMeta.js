import { useEffect } from 'react';

// Sets a <meta> tag and returns a function that puts the page back as it was
const setMeta = (attribute, key, content) => {
    let element = document.head.querySelector(`meta[${attribute}="${key}"]`);
    const created = !element;
    if (created) {
        element = document.createElement('meta');
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
    }
    const previous = element.getAttribute('content');
    element.setAttribute('content', content);

    return () => {
        if (created) element.remove();
        else if (previous === null) element.removeAttribute('content');
        else element.setAttribute('content', previous);
    };
};

/**
 * Per-page <title>, description, Open Graph tags and optional JSON-LD.
 * Previous values are restored (and created tags removed) when the page unmounts
 * or the values change.
 *
 * @param {{ title?: string, description?: string, image?: string, type?: string,
 *           publishedTime?: string, jsonLd?: object }} meta `image` must be an absolute URL.
 */
const usePageMeta = ({ title, description, image, type, publishedTime, jsonLd }) => {
    // The object identity changes every render, the serialised form does not
    const jsonLdText = jsonLd ? JSON.stringify(jsonLd).replace(/</g, '\\u003c') : null;

    useEffect(() => {
        const restore = [];
        const previousTitle = document.title;

        if (title) {
            document.title = title;
            restore.push(() => {
                document.title = previousTitle;
            });
            restore.push(setMeta('property', 'og:title', title));
        }
        if (description) {
            restore.push(setMeta('name', 'description', description));
            restore.push(setMeta('property', 'og:description', description));
        }
        if (image) restore.push(setMeta('property', 'og:image', image));
        if (type) restore.push(setMeta('property', 'og:type', type));
        if (publishedTime) restore.push(setMeta('property', 'article:published_time', publishedTime));

        if (jsonLdText) {
            const script = document.createElement('script');
            script.type = 'application/ld+json';
            script.textContent = jsonLdText;
            document.head.appendChild(script);
            restore.push(() => script.remove());
        }

        return () => restore.reverse().forEach((undo) => undo());
    }, [title, description, image, type, publishedTime, jsonLdText]);
};

export default usePageMeta;
