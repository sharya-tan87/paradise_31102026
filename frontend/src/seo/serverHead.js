/**
 * During the prerender, usePageMeta cannot touch a document (effects do not run on the server), so it
 * hands the head metadata it would have applied to this recorder instead. entry-server.jsx reads it
 * after rendering a route. Never used in the browser.
 */
let recorded = null;

export const recordHeadModel = (model) => {
    recorded = model;
};

export const takeHeadModel = () => {
    const model = recorded;
    recorded = null;
    return model;
};
