'use strict';

const fs = require('fs');
const path = require('path');
const Sequelize = require('sequelize');

const basename = path.basename(__filename);
const env = process.env.NODE_ENV || 'development';
const config = require(path.join(__dirname, '..', 'config', 'config.js'))[env];

const sequelize = config.use_env_variable
    ? new Sequelize(process.env[config.use_env_variable], config)
    : new Sequelize(config.database, config.username, config.password, config);

const db = {};

fs
    .readdirSync(__dirname)
    .filter((file) => file.indexOf('.') !== 0 && file !== basename && file.endsWith('.js') && !file.endsWith('.test.js'))
    .forEach((file) => {
        const model = require(path.join(__dirname, file))(sequelize, Sequelize.DataTypes);
        db[model.name] = model;
    });

Object.keys(db).forEach((modelName) => {
    if (db[modelName].associate) {
        db[modelName].associate(db);
    }
});

/**
 * MariaDB stores a JSON column as LONGTEXT, and the `mysql` dialect then returns it as a string
 * (MySQL returns the parsed value). Every JSON attribute without its own getter is parsed on read,
 * so responses and code see arrays/objects on both databases. `raw: true` queries bypass this.
 */
const parseJsonValue = (value) => {
    if (typeof value !== 'string') return value;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
};

Object.values(db).forEach((model) => {
    let changed = false;
    Object.entries(model.rawAttributes).forEach(([name, attribute]) => {
        if (attribute.type?.key !== 'JSON' || attribute.get) return;
        attribute.get = function getJsonAttribute() {
            return parseJsonValue(this.getDataValue(name));
        };
        changed = true;
    });
    if (changed) model.refreshAttributes();
});

db.sequelize = sequelize;
db.Sequelize = Sequelize;

module.exports = db;
