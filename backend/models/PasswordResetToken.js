/**
 * PasswordResetToken Model
 *
 * One row per emailed password-reset link. Only the SHA-256 digest of the
 * random token is stored, so a database leak does not expose usable links.
 * A token is valid while usedAt is null and expiresAt is in the future
 * (see services/passwordResetService.js).
 */
const { Model, DataTypes, Op } = require('sequelize');
const crypto = require('crypto');

module.exports = (sequelize) => {
    class PasswordResetToken extends Model {
        /** SHA-256 hex digest (64 characters) of a raw token. */
        static hashToken(token) {
            return crypto.createHash('sha256').update(token).digest('hex');
        }

        /**
         * Called periodically by the server's maintenance job: removes expired
         * and used tokens (neither can ever be redeemed again).
         * @returns {Promise<number>} Number of deleted tokens
         */
        static async cleanup() {
            return PasswordResetToken.destroy({
                where: {
                    [Op.or]: [
                        { expiresAt: { [Op.lt]: new Date() } },
                        { usedAt: { [Op.ne]: null } }
                    ]
                }
            });
        }
    }

    PasswordResetToken.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        userId: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'Users',
                key: 'id'
            }
        },
        tokenHash: {
            type: DataTypes.CHAR(64),
            allowNull: false
        },
        expiresAt: {
            type: DataTypes.DATE,
            allowNull: false
        },
        usedAt: {
            type: DataTypes.DATE,
            allowNull: true
        },
        created_at: DataTypes.DATE
    }, {
        sequelize,
        modelName: 'PasswordResetToken',
        tableName: 'password_reset_tokens',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: false,
        indexes: [
            { unique: true, fields: ['tokenHash'] },
            { fields: ['userId'] },
            { fields: ['expiresAt'] }
        ]
    });

    PasswordResetToken.associate = (models) => {
        PasswordResetToken.belongsTo(models.User, { foreignKey: 'userId', as: 'user', onDelete: 'CASCADE' });
    };

    return PasswordResetToken;
};
