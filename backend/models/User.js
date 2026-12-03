'use strict';
const { Model } = require('sequelize');
const bcrypt = require('bcryptjs');

const ROLES = Object.freeze(['admin', 'manager', 'dentist', 'staff', 'patient']);
const BCRYPT_COST = 10;
const CREDENTIAL_ATTRIBUTES = ['password_hash', 'failedLoginAttempts', 'lockUntil'];

module.exports = (sequelize, DataTypes) => {
    class User extends Model {
        static async hashPassword(password) {
            return bcrypt.hash(password, BCRYPT_COST);
        }

        /**
         * Requires the instance to be loaded with the `withCredentials` scope.
         */
        async validatePassword(password) {
            return bcrypt.compare(password, this.password_hash);
        }
    }

    User.ROLES = ROLES;

    User.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        username: {
            type: DataTypes.STRING(50),
            allowNull: false,
            unique: true
        },
        password_hash: {
            type: DataTypes.STRING(255),
            allowNull: false
        },
        role: {
            type: DataTypes.ENUM(...ROLES),
            allowNull: false,
            defaultValue: 'patient'
        },
        email: {
            type: DataTypes.STRING(100),
            allowNull: false,
            unique: true,
            validate: {
                isEmail: true
            }
        },
        firstName: {
            type: DataTypes.STRING(100),
            allowNull: true
        },
        lastName: {
            type: DataTypes.STRING(100),
            allowNull: true
        },
        active: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true
        },
        imagePath: {
            type: DataTypes.STRING(255),
            allowNull: true
        },
        failedLoginAttempts: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: 'failed_login_attempts'
        },
        lockUntil: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'lock_until'
        },
        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        },
        updated_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW
        }
    }, {
        sequelize,
        modelName: 'User',
        tableName: 'Users',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        // Credentials are never loaded unless explicitly requested, so a User
        // returned directly or through an include can never leak them.
        defaultScope: {
            attributes: { exclude: CREDENTIAL_ATTRIBUTES }
        },
        scopes: {
            withCredentials: {}
        }
    });
    return User;
};
