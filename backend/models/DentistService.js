'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
    // Join model for DentistProfile <-> Service; the associations are declared on those two models.
    class DentistService extends Model {}

    DentistService.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        dentistProfileId: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'dentist_profiles',
                key: 'id'
            }
        },
        serviceId: {
            type: DataTypes.UUID,
            allowNull: false,
            references: {
                model: 'services',
                key: 'id'
            }
        },
        customPrice: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: true // If null, use service's base price
        }
    }, {
        sequelize,
        modelName: 'DentistService',
        tableName: 'dentist_services',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at',
        indexes: [
            {
                unique: true,
                fields: ['dentistProfileId', 'serviceId']
            }
        ]
    });

    return DentistService;
};
