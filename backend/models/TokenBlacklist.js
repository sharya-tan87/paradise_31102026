/**
 * TokenBlacklist Model
 *
 * Holds the SHA-256 hash of access tokens revoked before their natural expiry
 * (logout). The raw token is never stored. Rows are removed once the token
 * would have expired anyway (see cleanupExpired).
 */

const { Model, DataTypes, Op } = require('sequelize');
const crypto = require('crypto');

module.exports = (sequelize) => {
    class TokenBlacklist extends Model {
        static hashToken(token) {
            return crypto.createHash('sha256').update(token).digest('hex');
        }

        /**
         * @param {string} token - Raw JWT
         * @returns {Promise<boolean>}
         */
        static async isBlacklisted(token) {
            const entry = await TokenBlacklist.findOne({
                where: { tokenHash: TokenBlacklist.hashToken(token) },
                attributes: ['id']
            });
            return entry !== null;
        }

        /**
         * Idempotent: blacklisting the same token twice is not an error.
         * @param {string} token - Raw JWT
         * @param {Date} expiresAt - When the token naturally expires
         */
        static async blacklist(token, expiresAt) {
            await TokenBlacklist.findOrCreate({
                where: { tokenHash: TokenBlacklist.hashToken(token) },
                defaults: { expiresAt }
            });
        }

        /**
         * Called periodically by the server's maintenance job.
         * @returns {Promise<number>} Number of deleted entries
         */
        static async cleanupExpired() {
            return TokenBlacklist.destroy({
                where: { expiresAt: { [Op.lt]: new Date() } }
            });
        }
    }

    TokenBlacklist.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        tokenHash: {
            type: DataTypes.CHAR(64),
            allowNull: false,
            unique: true
        },
        expiresAt: {
            type: DataTypes.DATE,
            allowNull: false
        }
    }, {
        sequelize,
        modelName: 'TokenBlacklist',
        tableName: 'token_blacklist',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: false,
        indexes: [
            { fields: ['expiresAt'] }
        ]
    });

    return TokenBlacklist;
};
