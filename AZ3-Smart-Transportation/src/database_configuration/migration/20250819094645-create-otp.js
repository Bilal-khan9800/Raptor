'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('otps', {
            otp_id: {
                type: Sequelize.INTEGER,
                allowNull: false,
                primaryKey: true,
                autoIncrement: true,
                unique: true
            },
            otp_code: {
                type: Sequelize.TEXT,
                allowNull: false
            },
            otp_type: {
                type: Sequelize.ENUM('MOBILE', 'EMAIL'),
                allowNull: false,
                defaultValue: 'MOBILE'
            },
            expires_at: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal("CURRENT_TIMESTAMP + INTERVAL '5 minutes'")
                // ✅ handled at DB level so it works properly on inserts
            },
            user_id: {
                type: Sequelize.INTEGER,
                allowNull: false
            }
        });

        // Add the foreign key (Otp belongsTo User)
        await queryInterface.addConstraint('otps', {
            fields: ['user_id'],
            type: 'foreign key',
            name: 'fk_otps_userId',
            references: {
                table: 'users',
                field: 'user_id'
            },
            onDelete: 'CASCADE',
            onUpdate: 'CASCADE'
        });

        await queryInterface.addIndex('otps', {
            fields: ['user_id'],
            name: 'unique_otp_userId',
            unique: true,
            using: 'BTREE',
        });
    },

    async down(queryInterface, _Sequelize) {
        // Remove FK
        await queryInterface.removeConstraint('otps', 'fk_otps_userId');

        // Drop ENUM (Postgres-specific) before dropping table
        await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_otps_otp_type";');

        // Drop table
        await queryInterface.dropTable('otps');
    }
};
