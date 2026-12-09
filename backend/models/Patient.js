const { Model, DataTypes } = require('sequelize');
const { encrypt, decrypt, blindIndex } = require('../utils/encryption');

/**
 * PHI encrypted at rest. The attribute getters/setters below make this
 * transparent: dataValues (and therefore the database) always hold
 * ciphertext, while every read through the model — find, include, create,
 * instance or bulk update, toJSON — yields plaintext.
 *
 * Exact-match lookup by phone goes through `phoneHash` (see Patient.hashPhone);
 * `raw: true` queries bypass the getters and return ciphertext, so do not use
 * them to read these fields.
 */
const ENCRYPTED_FIELDS = ['phone', 'medicalHistory', 'allergies', 'currentMedications'];
const HIDDEN_FIELDS = ['phoneHash'];

const toStoredValue = (value) => (value === undefined || value === '' ? null : value);

/**
 * @param {string} field
 * @param {boolean} allowNull
 * @param {(instance: Model, plaintext: string|null) => void} [afterSet]
 */
function encryptedAttribute(field, allowNull, afterSet) {
    return {
        type: DataTypes.TEXT,
        allowNull,
        get() {
            return decrypt(this.getDataValue(field));
        },
        set(value) {
            const next = toStoredValue(value);
            const current = this.getDataValue(field);
            const unchanged = next === null
                ? current === null
                : current != null && decrypt(current) === String(next);
            if (unchanged) return;

            this.setDataValue(field, encrypt(next));
            if (afterSet) afterSet(this, next);
        }
    };
}

module.exports = (sequelize) => {
    class Patient extends Model {
        static associate(models) {
            Patient.belongsTo(models.User, { foreignKey: 'userId', as: 'portalUser', onDelete: 'SET NULL' });
            models.User.hasOne(Patient, { foreignKey: 'userId', as: 'patientRecord', onDelete: 'SET NULL' });
        }

        /**
         * Keyed hash of the phone normalised to digits only, for exact-match
         * lookup: `Patient.findAll({ where: { phoneHash: Patient.hashPhone(q) } })`.
         * @param {string} phone
         * @returns {string|null}
         */
        static hashPhone(phone) {
            const digits = String(phone ?? '').replace(/\D/g, '');
            return digits ? blindIndex(digits) : null;
        }

        /**
         * Allocates the next hospital number (HN-00001, ...). Safe under
         * concurrency; pass the caller's transaction so a rolled-back create
         * also gives the number back.
         * @param {{ transaction?: import('sequelize').Transaction }} [options]
         * @returns {Promise<string>}
         */
        static async generateHN(options = {}) {
            const next = await sequelize.models.SequenceCounter.next('patient_hn', options);
            return `HN-${String(next).padStart(5, '0')}`;
        }

        toJSON() {
            const values = super.toJSON();
            HIDDEN_FIELDS.forEach((field) => delete values[field]);
            return values;
        }
    }

    Patient.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        hn: {
            type: DataTypes.STRING(50),
            allowNull: false,
            unique: true
        },
        title: {
            type: DataTypes.ENUM('Mr.', 'Ms.', 'Mrs.', 'Dr.'),
            allowNull: false
        },
        firstName: {
            type: DataTypes.STRING(100),
            allowNull: false
        },
        lastName: {
            type: DataTypes.STRING(100),
            allowNull: false
        },
        dateOfBirth: {
            type: DataTypes.DATEONLY,
            allowNull: false
        },
        gender: {
            type: DataTypes.ENUM('male', 'female', 'other'),
            allowNull: false
        },
        phone: encryptedAttribute('phone', false, (patient, plaintext) => {
            patient.setDataValue('phoneHash', Patient.hashPhone(plaintext));
        }),
        phoneHash: {
            type: DataTypes.CHAR(64),
            allowNull: true
        },
        email: {
            type: DataTypes.STRING(100),
            allowNull: true,
            validate: {
                isEmail: true
            }
        },
        address: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        emergencyContactName: {
            type: DataTypes.STRING(100),
            allowNull: true
        },
        emergencyContactPhone: {
            type: DataTypes.STRING(20),
            allowNull: true
        },
        dentalComplaint: {
            type: DataTypes.TEXT,
            allowNull: true
        },
        lastDentalVisit: {
            type: DataTypes.STRING(100),
            allowNull: true
        },
        medicalHistory: encryptedAttribute('medicalHistory', true),
        allergies: encryptedAttribute('allergies', true),
        currentMedications: encryptedAttribute('currentMedications', true),
        active: {
            type: DataTypes.BOOLEAN,
            defaultValue: true
        },
        // Patient-portal login allowed to see this record (role `patient`, at most one record per
        // user). Set by staff through PATCH /api/patients/:hn; null when the patient has no account.
        userId: {
            type: DataTypes.UUID,
            allowNull: true,
            unique: 'patients_user_id_unique',
            references: {
                model: 'Users',
                key: 'id'
            }
        }
    }, {
        sequelize,
        modelName: 'Patient',
        tableName: 'patients',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        defaultScope: {
            attributes: { exclude: HIDDEN_FIELDS }
        },
        hooks: {
            // Patient.update() passes values through the attribute setters only
            // while building the instance it validates; without validation they
            // would be written unencrypted.
            beforeBulkUpdate(options) {
                const touchesEncrypted = ENCRYPTED_FIELDS.some((field) => field in options.attributes);
                if (touchesEncrypted && options.validate === false) {
                    throw new Error('Patient.update() of encrypted fields requires validation to be enabled');
                }
            }
        },
        indexes: [
            { fields: ['phoneHash'] }
        ]
    });

    return Patient;
};
