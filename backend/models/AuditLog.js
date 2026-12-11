const { Model, DataTypes } = require('sequelize');

/**
 * Who did what, to which record, from where. Rows are written only through
 * services/auditService.js (which strips secrets and sensitive values) and are
 * append-only: the model refuses updates and deletes.
 *
 * actorId is nullable and its foreign key is ON DELETE SET NULL, so deleting a
 * user never deletes history; actorUsername and actorRole are a snapshot taken
 * when the event happened.
 */
const ACTIONS = Object.freeze([
    'LOGIN_SUCCESS',
    'LOGIN_FAILURE',
    'LOGOUT',
    'LOGOUT_ALL',
    'PASSWORD_CHANGE',
    'PASSWORD_RESET',
    'CREATE',
    'UPDATE',
    'DELETE',
    'ROLE_CHANGE',
    'SUSPEND',
    'ACTIVATE',
    'STATUS_TOGGLE',
    'DEACTIVATE',
    'PAYMENT_RECORDED',
    'REPORT_GENERATED'
]);

const ENTITY_TYPES = Object.freeze([
    'user',
    'dentist_profile',
    'service',
    'procedure',
    'clinic_setting',
    'promotion',
    'testimonial',
    'expense',
    'inventory_item',
    'patient',
    'invoice',
    'report',
    'treatment',
    'appointment',
    'appointment_request'
]);

const rejectChange = () => {
    throw new Error('Audit log entries are append-only and cannot be changed or deleted');
};

module.exports = (sequelize) => {
    class AuditLog extends Model {
        static associate(models) {
            AuditLog.belongsTo(models.User, {
                foreignKey: 'actorId',
                as: 'actor',
                onDelete: 'SET NULL',
                constraints: false
            });
        }
    }

    AuditLog.ACTIONS = ACTIONS;
    AuditLog.ENTITY_TYPES = ENTITY_TYPES;

    AuditLog.init({
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true
        },
        actorId: {
            type: DataTypes.UUID,
            allowNull: true
        },
        actorUsername: {
            type: DataTypes.STRING(50),
            allowNull: true
        },
        actorRole: {
            type: DataTypes.STRING(20),
            allowNull: true
        },
        action: {
            type: DataTypes.STRING(40),
            allowNull: false
        },
        entityType: {
            type: DataTypes.STRING(40),
            allowNull: false
        },
        entityId: {
            type: DataTypes.STRING(64),
            allowNull: true
        },
        // { fields?: string[], before?: {}, after?: {}, metadata?: {} } — never secrets (see auditService)
        changes: {
            type: DataTypes.JSON,
            allowNull: true,
            get() {
                // MariaDB stores JSON as LONGTEXT, so the driver may hand back a string.
                const raw = this.getDataValue('changes');
                if (typeof raw !== 'string') return raw ?? null;
                try {
                    return JSON.parse(raw);
                } catch {
                    return null;
                }
            }
        },
        ipAddress: {
            type: DataTypes.STRING(45),
            allowNull: true
        },
        userAgent: {
            type: DataTypes.STRING(255),
            allowNull: true
        },
        created_at: DataTypes.DATE(3)
    }, {
        sequelize,
        modelName: 'AuditLog',
        tableName: 'audit_logs',
        timestamps: true,
        createdAt: 'created_at',
        updatedAt: false,
        hooks: {
            beforeUpdate: rejectChange,
            beforeBulkUpdate: rejectChange,
            beforeDestroy: rejectChange,
            beforeBulkDestroy: rejectChange
        }
    });

    return AuditLog;
};
