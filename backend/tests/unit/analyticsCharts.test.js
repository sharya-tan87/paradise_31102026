// The controller only needs its models at request time; fillMonths is pure.
jest.mock('../../models', () => ({ Patient: {}, Appointment: {}, Payment: {} }));

const { fillMonths } = require('../../controllers/analyticsController');

describe('dashboard chart months', () => {
    it('includes months without data as zero so the axis has no gaps', () => {
        const period = { startDate: '2026-09-01', endDate: '2026-12-06' };
        const rows = [{ month: '2026-10', revenue: 1500.5 }, { month: '2026-12', revenue: 535 }];
        expect(fillMonths(period, rows, 'revenue')).toEqual([
            { month: 'Sep 26', revenue: 0 },
            { month: 'Oct 26', revenue: 1500.5 },
            { month: 'Nov 26', revenue: 0 },
            { month: 'Dec 26', revenue: 535 }
        ]);
    });

    it('returns one zero point per month when nothing happened', () => {
        expect(fillMonths({ startDate: '2026-12-01', endDate: '2026-12-06' }, [], 'count'))
            .toEqual([{ month: 'Dec 26', count: 0 }]);
    });
});
