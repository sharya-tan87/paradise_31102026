'use strict';

const { encrypt, decrypt, isEncrypted, blindIndex } = require('../utils/encryption');
const {
    addColumnIfMissing,
    addIndexIfMissing,
    removeColumnIfExists,
    removeIndexesOn
} = require('./helpers/schema');

const ENCRYPTED_FIELDS = ['phone', 'medicalHistory', 'allergies', 'currentMedications'];

// Must stay identical to Patient.hashPhone.
const hashPhone = (phone) => {
    const digits = String(phone ?? '').replace(/\D/g, '');
    return digits ? blindIndex(digits) : null;
};

function decryptOrFail(value, patientId, field) {
    const plaintext = decrypt(value);
    if (plaintext === null) {
        throw new Error(`Cannot decrypt patients.${field} for patient ${patientId}: is ENCRYPTION_KEY the key the data was written with?`);
    }
    return plaintext;
}

/**
 * patients.phone holds AES-256-GCM ciphertext (~90 chars), which never fit
 * the old VARCHAR(20); it becomes TEXT and gets a keyed hash `phoneHash` for
 * exact-match lookup. Existing rows are brought in line: plaintext PHI left by
 * earlier code is encrypted and phoneHash is filled in. Needs ENCRYPTION_KEY
 * whenever the table has rows.
 */
module.exports = {
    async up(queryInterface, Sequelize) {
        await removeIndexesOn(queryInterface, 'patients', ['phone']);
        await queryInterface.changeColumn('patients', 'phone', {
            type: Sequelize.TEXT,
            allowNull: false
        });
        await addColumnIfMissing(queryInterface, 'patients', 'phoneHash', {
            type: Sequelize.CHAR(64),
            allowNull: true
        });
        await addIndexIfMissing(queryInterface, 'patients', ['phoneHash'], { name: 'patients_phone_hash' });

        await queryInterface.sequelize.transaction(async (transaction) => {
            const [patients] = await queryInterface.sequelize.query(
                `SELECT id, phoneHash, ${ENCRYPTED_FIELDS.join(', ')} FROM patients FOR UPDATE`,
                { transaction }
            );
            for (const patient of patients) {
                const changes = {};
                let phone = null;
                for (const field of ENCRYPTED_FIELDS) {
                    const value = patient[field];
                    if (value === null || value === '') continue;
                    if (isEncrypted(value)) {
                        const plaintext = decryptOrFail(value, patient.id, field);
                        if (field === 'phone') phone = plaintext;
                    } else {
                        changes[field] = encrypt(value);
                        if (field === 'phone') phone = value;
                    }
                }
                const phoneHash = hashPhone(phone);
                if (phoneHash !== patient.phoneHash) changes.phoneHash = phoneHash;

                if (Object.keys(changes).length > 0) {
                    await queryInterface.bulkUpdate('patients', changes, { id: patient.id }, { transaction });
                }
            }
        });
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            const [patients] = await queryInterface.sequelize.query(
                'SELECT id, phone FROM patients FOR UPDATE',
                { transaction }
            );
            for (const patient of patients) {
                if (isEncrypted(patient.phone)) {
                    const phone = decryptOrFail(patient.phone, patient.id, 'phone');
                    await queryInterface.bulkUpdate('patients', { phone }, { id: patient.id }, { transaction });
                }
            }
        });

        await removeColumnIfExists(queryInterface, 'patients', 'phoneHash');
        await queryInterface.changeColumn('patients', 'phone', {
            type: Sequelize.STRING(20),
            allowNull: false
        });
        await addIndexIfMissing(queryInterface, 'patients', ['phone']);
    }
};
