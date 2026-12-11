'use strict';
const { Model } = require('sequelize');

/**
 * One clinic-wide setting: a key and its JSON-encoded value. Rows exist only for settings that
 * have been changed; a missing row means the default from services/clinicSettingsService.js,
 * which is also the only place that knows which keys exist and what values they accept.
 */
module.exports = (sequelize, DataTypes) => {
    class ClinicSetting extends Model {}

    ClinicSetting.init({
        key: {
            type: DataTypes.STRING(64),
            primaryKey: true,
            allowNull: false
        },
        // JSON text ('"fdi"', 'true', '15'): written and parsed by the service
        value: {
            type: DataTypes.TEXT,
            allowNull: false
        },
        updatedBy: {
            type: DataTypes.UUID,
            allowNull: true
        }
    }, {
        sequelize,
        modelName: 'ClinicSetting',
        tableName: 'clinic_settings',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    });

    return ClinicSetting;
};
