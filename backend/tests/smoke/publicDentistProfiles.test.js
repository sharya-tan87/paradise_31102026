const crypto = require('crypto');
const request = require('supertest');

// The PHI encryption key is validated when the models load; these tests never open a database
// connection (DentistProfile.findAll / sequelize.query are stubbed).
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const app = require('../../app');
const { DentistProfile, User, sequelize } = require('../../models');

afterAll(() => sequelize.close());

const ENDPOINT = '/api/dentist-profiles/public';

const PUBLIC_KEYS = ['bio', 'bioTh', 'firstName', 'id', 'imagePath', 'lastName', 'role', 'specializations'];

const SENSITIVE_KEYS = [
    'email', 'username', 'password_hash', 'licenseNumber', 'consultationFee', 'certificates',
    'education', 'experience', 'availableDays', 'workingHours', 'lockUntil', 'failedLoginAttempts',
    'userId', 'active', 'user', 'services', 'created_at', 'updated_at'
];

/**
 * A fully populated DentistProfile instance (with its User), including every sensitive column,
 * so the tests prove the endpoint whitelists fields rather than relying on the query alone.
 */
const buildProfile = ({ role = 'dentist', active = true, firstName, profileImage = null, userImage = null, ...profile } = {}) =>
    DentistProfile.build({
        id: crypto.randomUUID(),
        userId: crypto.randomUUID(),
        licenseNumber: 'TDC-12345',
        specializations: ['general_dentistry'],
        certificates: [{ name: 'Implant cert', issuedBy: 'Dental Council' }],
        education: [{ degree: 'DDS', institution: 'Chulalongkorn', year: 2010 }],
        experience: '10 years',
        bio: 'Bio EN',
        bioTh: 'Bio TH',
        consultationFee: '500.00',
        imagePath: profileImage,
        ...profile,
        user: {
            id: crypto.randomUUID(),
            username: `${firstName}.user`.toLowerCase(),
            email: `${firstName}@clinic.test`.toLowerCase(),
            password_hash: '$2a$10$abcdefghijklmnopqrstuv',
            failedLoginAttempts: 3,
            lockUntil: new Date(),
            role,
            active,
            firstName,
            lastName: 'Example',
            imagePath: userImage
        }
    }, { include: [{ model: User, as: 'user' }] });

const stubProfiles = (profiles, dentistUsers = []) => {
    jest.spyOn(User, 'findAll').mockResolvedValue(dentistUsers);
    return jest.spyOn(DentistProfile, 'findAll').mockResolvedValue(profiles);
};

const buildUser = (overrides = {}) => User.build({
    id: crypto.randomUUID(),
    username: 'nopro',
    email: 'nopro@clinic.test',
    password_hash: '$2a$10$abcdefghijklmnopqrstuv',
    role: 'dentist',
    active: true,
    firstName: 'NoProfile',
    lastName: 'Example',
    imagePath: null,
    ...overrides
});

afterEach(() => jest.restoreAllMocks());

describe('GET /api/dentist-profiles/public', () => {
    it('needs no authentication and is not shadowed by the authenticated /:id route', async () => {
        stubProfiles([buildProfile({ firstName: 'Anan' })]);

        const response = await request(app).get(ENDPOINT);

        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toMatch(/application\/json/);
        expect(Array.isArray(response.body)).toBe(true);
        expect(response.body).toHaveLength(1);
    });

    it('returns exactly the whitelisted fields and never leaks credentials or private profile data', async () => {
        stubProfiles([buildProfile({ firstName: 'Anan', specializations: ['orthodontics', 'implantology'] })]);

        const response = await request(app).get(ENDPOINT);
        const [member] = response.body;

        expect(Object.keys(member).sort()).toEqual(PUBLIC_KEYS);
        SENSITIVE_KEYS.forEach((key) => expect(member).not.toHaveProperty(key));
        expect(JSON.stringify(response.body)).not.toMatch(/clinic\.test|TDC-12345|\$2a\$|500\.00|Dental Council/);
        expect(member).toEqual({
            id: expect.any(String),
            firstName: 'Anan',
            lastName: 'Example',
            role: 'dentist',
            specializations: ['orthodontics', 'implantology'],
            bio: 'Bio EN',
            bioTh: 'Bio TH',
            imagePath: null
        });
    });

    it('excludes staff even when they have a dentist profile, and excludes patients', async () => {
        stubProfiles([
            buildProfile({ firstName: 'Dentist', role: 'dentist' }),
            buildProfile({ firstName: 'Assistant', role: 'staff' }),
            buildProfile({ firstName: 'Patient', role: 'patient' })
        ]);

        const response = await request(app).get(ENDPOINT);

        expect(response.status).toBe(200);
        expect(response.body.map((member) => member.firstName)).toEqual(['Dentist']);
    });

    it('excludes inactive users', async () => {
        stubProfiles([
            buildProfile({ firstName: 'Active', active: true }),
            buildProfile({ firstName: 'Inactive', active: false }),
            buildProfile({ firstName: 'InactiveOwner', role: 'admin', active: false })
        ]);

        const response = await request(app).get(ENDPOINT);

        expect(response.body.map((member) => member.firstName)).toEqual(['Active']);
    });

    it('includes a manager or admin who has a dentist profile, ordered admin, manager, dentist, then firstName', async () => {
        stubProfiles([
            buildProfile({ firstName: 'Zed', role: 'dentist' }),
            buildProfile({ firstName: 'Mali', role: 'manager' }),
            buildProfile({ firstName: 'Bee', role: 'dentist' }),
            buildProfile({ firstName: 'Owner', role: 'admin' })
        ]);

        const response = await request(app).get(ENDPOINT);

        expect(response.body.map(({ firstName, role }) => `${role}:${firstName}`)).toEqual([
            'admin:Owner',
            'manager:Mali',
            'dentist:Bee',
            'dentist:Zed'
        ]);
    });

    it('lists active dentists without a profile, once each, and skips nameless or non-dentist accounts', async () => {
        const withProfile = buildProfile({ firstName: 'Anan' });
        stubProfiles([withProfile], [
            buildUser({ userImage: null, imagePath: '/uploads/profiles/n.png' }),
            buildUser({ id: withProfile.user.id, firstName: 'Anan' }),
            buildUser({ firstName: '', lastName: '' }),
            buildUser({ firstName: 'Sneaky', role: 'staff' }),
            buildUser({ firstName: 'Gone', active: false })
        ]);

        const response = await request(app).get(ENDPOINT);

        expect(response.body.map((member) => member.firstName)).toEqual(['Anan', 'NoProfile']);
        const bare = response.body[1];
        expect(Object.keys(bare).sort()).toEqual(PUBLIC_KEYS);
        expect(bare).toMatchObject({ role: 'dentist', specializations: [], bio: null, bioTh: null, imagePath: '/uploads/profiles/n.png' });
        expect(JSON.stringify(response.body)).not.toMatch(/clinic\.test|\$2a\$/);
    });

    it('uses the profile image, falls back to the user image, and normalizes missing values', async () => {
        stubProfiles([
            buildProfile({ firstName: 'A', profileImage: '/uploads/dentist-profiles/a.png', userImage: '/uploads/profiles/a.png' }),
            buildProfile({ firstName: 'B', userImage: '/uploads/profiles/b.png' }),
            buildProfile({ firstName: 'C', bio: '', bioTh: null, specializations: null })
        ]);

        const response = await request(app).get(ENDPOINT);
        const byName = Object.fromEntries(response.body.map((member) => [member.firstName, member]));

        expect(byName.A.imagePath).toBe('/uploads/dentist-profiles/a.png');
        expect(byName.B.imagePath).toBe('/uploads/profiles/b.png');
        expect(byName.C).toMatchObject({ imagePath: null, bio: null, bioTh: null, specializations: [] });
    });

    it('parses specializations stored as JSON text (MariaDB returns JSON columns as strings)', async () => {
        const profile = buildProfile({ firstName: 'Text' });
        profile.setDataValue('specializations', '["endodontics","periodontics"]');
        stubProfiles([profile]);

        const response = await request(app).get(ENDPOINT);

        expect(response.body[0].specializations).toEqual(['endodontics', 'periodontics']);
    });

    it('queries with an INNER JOIN on active doctor-role users and selects no sensitive columns', async () => {
        const querySpy = jest.spyOn(sequelize, 'query').mockResolvedValue([]);

        const response = await request(app).get(ENDPOINT);

        expect(response.status).toBe(200);
        expect(response.body).toEqual([]);
        const sql = querySpy.mock.calls.map(([statement]) => String(statement)).find((statement) => /dentist_profiles/.test(statement));
        expect(sql).toBeDefined();
        expect(sql).toMatch(/INNER JOIN `Users` AS `user`/);
        expect(sql).toMatch(/`user`\.`role` IN \('admin', 'manager', 'dentist'\)/);
        expect(sql).toMatch(/`user`\.`active` = true/);
        expect(sql).not.toMatch(/staff|patient/);
        expect(sql).not.toMatch(/email|username|password_hash|licenseNumber|consultationFee|certificates|lock_until|failed_login_attempts/);
    });

    it('answers a database failure with a generic 500 and no internal detail', async () => {
        jest.spyOn(DentistProfile, 'findAll').mockRejectedValue(new Error('ER_ACCESS_DENIED: secret-host:3306'));

        const response = await request(app).get(ENDPOINT);

        expect(response.status).toBe(500);
        expect(response.body).toEqual({ success: false, code: 'LOAD_FAILED', message: 'Failed to fetch team' });
    });
});
