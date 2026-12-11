/**
 * SEED DATA ONLY. A static copy of the original procedure list, used by the demo-data seeders so
 * they can price treatments without a database lookup. The app itself reads procedures from the
 * `procedures` table (maintained on Service Management > Procedures), never from this file.
 */
module.exports = [
    { code: 'D0120', label: 'Periodic Oral Evaluation', price: 500 },
    { code: 'D1110', label: 'Prophylaxis (Adult)', price: 800 },
    { code: 'D2140', label: 'Amalgam Filling - 1 Surface', price: 1200 },
    { code: 'D2150', label: 'Composite Filling - 1 Surface', price: 1500 },
    { code: 'D2750', label: 'Crown - Porcelain', price: 8000 },
    { code: 'D7140', label: 'Extraction, Erupted Tooth', price: 1500 },
    { code: 'D0140', label: 'Limited Oral Evaluation', price: 400 },
    { code: 'D0220', label: 'Intraoral - Periapical First Image', price: 200 },
    { code: 'D0272', label: 'Bitewings - Two Images', price: 400 },
    { code: 'D1206', label: 'Topical Application of Fluoride Varnish', price: 300 },
    { code: 'D1351', label: 'Sealant - Per Tooth', price: 500 },
    { code: 'D3310', label: 'Endodontic Therapy, Anterior Tooth', price: 5000 },
    { code: 'D3320', label: 'Endodontic Therapy, Bicuspid Tooth', price: 7000 },
    { code: 'D3330', label: 'Endodontic Therapy, Molar', price: 9000 },
    { code: 'D4341', label: 'Periodontal Scaling and Root Planing', price: 2000 }
];
