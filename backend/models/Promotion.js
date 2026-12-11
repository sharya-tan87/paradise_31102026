'use strict';
const { Model } = require('sequelize');

/**
 * A promotional package card on the public home page ("Pricing" section). Maintained by the clinic
 * team in the app (Dashboard > Website content); only published rows reach the website.
 *
 * Thai is the required language; an empty English field falls back to the Thai one on the site.
 * All text is plain text. `itemsTh` / `itemsEn` hold one included item per line.
 * The price slot shows `priceAmount` (baht) when set, and/or the `highlight` line (e.g. a discount).
 */
const ICONS = Object.freeze(['shield', 'star', 'sparkles', 'heart', 'smile', 'gift']);

module.exports = (sequelize, DataTypes) => {
    class Promotion extends Model {}

    Promotion.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        icon: {
            type: DataTypes.STRING(20),
            allowNull: false,
            defaultValue: 'sparkles'
        },
        featured: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        badgeTh: { type: DataTypes.STRING(60), allowNull: true },
        badgeEn: { type: DataTypes.STRING(60), allowNull: true },
        titleTh: { type: DataTypes.STRING(120), allowNull: false },
        titleEn: { type: DataTypes.STRING(120), allowNull: true },
        itemsTh: { type: DataTypes.STRING(600), allowNull: true },
        itemsEn: { type: DataTypes.STRING(600), allowNull: true },
        priceLabelTh: { type: DataTypes.STRING(60), allowNull: true },
        priceLabelEn: { type: DataTypes.STRING(60), allowNull: true },
        priceAmount: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
        highlightTh: { type: DataTypes.STRING(80), allowNull: true },
        highlightEn: { type: DataTypes.STRING(80), allowNull: true },
        finePrintTh: { type: DataTypes.STRING(200), allowNull: true },
        finePrintEn: { type: DataTypes.STRING(200), allowNull: true },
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
        modelName: 'Promotion',
        tableName: 'promotions',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    });

    Promotion.ICONS = ICONS;

    return Promotion;
};
