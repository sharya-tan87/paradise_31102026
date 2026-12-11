/**
 * Which blog article explains a service. Services are managed in the dashboard (free-text names,
 * only a coarse `category`), so the match is on the English and Thai names; order matters
 * ("scaling and root planing" must reach root-planing before scaling).
 * Services without an article (whitening, root canal, general check-up) get no link.
 */
const NAME_RULES = [
    ['root-planing', /root\s*planing|เกลารากฟัน|periodont|โรคเหงือก/i],
    ['scaling', /scaling|teeth cleaning|dental cleaning|prophylaxis|ขูดหินปูน/i],
    ['wisdom-teeth', /wisdom|ฟันคุด/i],
    ['tooth-extraction', /extraction|ถอนฟัน/i],
    ['tooth-filling', /filling|อุดฟัน/i],
    ['post-and-core', /post\s*(and|&)\s*core|เดือยฟัน/i],
    ['dental-crowns', /crown|ครอบฟัน/i],
    ['dentures', /denture|ฟันปลอม/i],
    ['dental-implants', /implant|รากฟันเทียม|รากเทียม/i],
    ['orthodontics', /orthodont|braces|aligner|invisalign|จัดฟัน/i],
    ['veneers', /veneer|วีเนียร์/i],
    ['pediatric-dentistry', /pediatric|paediatric|children|child|ทันตกรรมเด็ก|ทันตกรรมสำหรับเด็ก/i]
];

/** Fallback cards (locale keys services.<key>) that name one treatment unambiguously. */
const KEY_SLUGS = {
    implants: 'dental-implants',
    ortho: 'orthodontics',
    pediatric: 'pediatric-dentistry',
    oral_surgery: 'tooth-extraction',
    periodontics: 'root-planing'
};

/** @param {{ name?: string, nameTh?: string, key?: string }} service */
export const getServiceArticleSlug = ({ name, nameTh, key } = {}) => {
    if (key && KEY_SLUGS[key]) return KEY_SLUGS[key];
    const text = `${name ?? ''} ${nameTh ?? ''}`;
    const rule = NAME_RULES.find(([, pattern]) => pattern.test(text));
    return rule ? rule[0] : null;
};
