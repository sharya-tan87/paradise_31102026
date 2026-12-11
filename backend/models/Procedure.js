'use strict';
const { Model } = require('sequelize');

/**
 * A dental procedure the clinic can record on a treatment: code, names (clinical and
 * patient-friendly, English and Thai) and the standard price. Maintained by the clinic team in the
 * app. Treatments store only the code (Treatment.procedureCodes), so a procedure is never deleted;
 * it is deactivated, which hides it from new treatments while old records keep resolving its name.
 */
module.exports = (sequelize, DataTypes) => {
    class Procedure extends Model {}

    Procedure.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        code: {
            type: DataTypes.STRING(20),
            allowNull: false,
            unique: true
        },
        label: {
            type: DataTypes.STRING(150),
            allowNull: false
        },
        labelTh: {
            type: DataTypes.STRING(150),
            allowNull: true
        },
        patientLabel: {
            type: DataTypes.STRING(150),
            allowNull: true
        },
        patientLabelTh: {
            type: DataTypes.STRING(150),
            allowNull: true
        },
        price: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0
        },
        active: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true
        },
        sortOrder: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        }
    }, {
        sequelize,
        modelName: 'Procedure',
        tableName: 'procedures',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    });

    return Procedure;
};
