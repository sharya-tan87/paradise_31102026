/**
 * RefreshToken Model
 *
 * Stores the SHA-256 hash of every issued refresh token so tokens can be
 * rotated and revoked. Revoked rows are kept until they expire: presenting a
 * revoked token again is treated as token theft (see authController.refresh).
 */

const { Model, DataTypes, Op } = require('sequelize');
const crypto = require('crypto');

module.exports = (sequelize) => {
    class RefreshToken extends Model {
        static hashToken(token) {
            return crypto.createHash('sha256').update(token).digest('hex');
        }

        /**
         * @param {string} userId
         * @param {string} token - Raw refresh JWT
         * @param {Date} expiresAt - Must equal the JWT's own `exp`
         * @param {object} [options] - Sequelize options (e.g. transaction)
         */
        static async storeToken(userId, token, expiresAt, options = {}) {
            return RefreshToken.create({
                userId,
                tokenHash: RefreshToken.hashToken(token),
                expiresAt
            }, options);
        }

        /**
         * @param {string} token - Raw refresh JWT
         * @returns {Promise<RefreshToken|null>} The stored entry, revoked or not
         */
        static async findByToken(token) {
            return RefreshToken.findOne({
                where: { tokenHash: RefreshToken.hashToken(token) }
            });
        }

        /**
         * Atomically revokes one active token.
         * @returns {Promise<boolean>} false if it was already revoked (lost a race)
         */
        static async revokeById(id, options = {}) {
            const [updated] = await RefreshToken.update(
                { isRevoked: true },
                { ...options, where: { id, isRevoked: false } }
            );
            return updated > 0;
        }

        /**
         * Revokes the given token if it belongs to the user.
         * @returns {Promise<boolean>}
         */
        static async revokeUserToken(userId, token) {
            const [updated] = await RefreshToken.update(
                { isRevoked: true },
                { where: { userId, tokenHash: RefreshToken.hashToken(token), isRevoked: false } }
            );
            return updated > 0;
        }

        /**
         * Ends every session of the user (password change, deactivation, token reuse).
         * @returns {Promise<number>} Number of revoked tokens
         */
        static async revokeAllUserTokens(userId, options = {}) {
            const [updated] = await RefreshToken.update(
                { isRevoked: true },
                { ...options, where: { userId, isRevoked: false } }
            );
            return updated;
        }

        /**
         * Called periodically by the server's maintenance job. Only expired
         * rows are deleted so reuse of a revoked token stays detectable for
         * the token's whole lifetime.
         * @returns {Promise<number>} Number of deleted tokens
         */
        static async cleanup() {
            return RefreshToken.destroy({
                where: { expiresAt: { [Op.lt]: new Date() } }
            });
        }
    }

    RefreshToken.init({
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
            type: DataTypes.STRING(64),
            allowNull: false
        },
        expiresAt: {
            type: DataTypes.DATE,
            allowNull: false
        },
        isRevoked: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        }
    }, {
        sequelize,
        modelName: 'RefreshToken',
        tableName: 'refresh_tokens',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [
            { fields: ['userId'] },
            { unique: true, fields: ['tokenHash'] },
            { fields: ['expiresAt'] }
        ]
    });

    return RefreshToken;
};
