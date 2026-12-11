'use strict';
const { Model } = require('sequelize');

/**
 * A patient testimonial on the public home page ("Reviews" section). Maintained by the clinic team
 * in the app (Dashboard > Website content); only published rows reach the website.
 *
 * Thai is the required language; an empty English field falls back to the Thai one on the site.
 * All text is plain text. `rating` is 1-5 stars, or NULL to show no stars.
 */
module.exports = (sequelize, DataTypes) => {
    class Testimonial extends Model {}

    Testimonial.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        authorNameTh: { type: DataTypes.STRING(80), allowNull: false },
        authorNameEn: { type: DataTypes.STRING(80), allowNull: true },
        serviceTh: { type: DataTypes.STRING(100), allowNull: true },
        serviceEn: { type: DataTypes.STRING(100), allowNull: true },
        quoteTh: { type: DataTypes.STRING(600), allowNull: false },
        quoteEn: { type: DataTypes.STRING(600), allowNull: true },
        rating: { type: DataTypes.TINYINT, allowNull: true },
        published: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        sortOrder: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0
        }
    }, {
        sequelize,
        modelName: 'Testimonial',
        tableName: 'testimonials',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    });

    return Testimonial;
};
