'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {

        await queryInterface.addColumn(
            'user_invitations',
            'sms_sid',
            {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null,
            }
        );

        // Remove the default value for the status column
        await queryInterface.sequelize.query(`
            ALTER TABLE user_invitations
                ALTER COLUMN status
                    DROP DEFAULT
        `);

        // Create a new ENUM type with additional values
        await queryInterface.sequelize.query(`
            CREATE TYPE enum_user_invitations_status_new AS ENUM (
            'PENDING',
            'SENT',
            'SENT_FAILED',
            'SENT_DELIVERED',
            'ACCEPTED'
            )
        `);

        // Alter the table to use the new ENUM type
        await queryInterface.sequelize.query(`
            ALTER TABLE user_invitations
            ALTER
            COLUMN status
            TYPE enum_user_invitations_status_new
            USING (status::text::enum_user_invitations_status_new)
        `);

        // Restore the default value for the status column
        await queryInterface.sequelize.query(`
            ALTER TABLE user_invitations
                ALTER COLUMN status
                    SET DEFAULT 'PENDING'::enum_user_invitations_status_new
        `);

        // Drop the old ENUM type
        await queryInterface.sequelize.query(`
            DROP TYPE IF EXISTS enum_user_invitations_status
        `);

        // Rename the new ENUM type to the original name
        await queryInterface.sequelize.query(`
            ALTER TYPE enum_user_invitations_status_new
            RENAME TO enum_user_invitations_status
        `);
    },

    async down(_queryInterface, _Sequelize) {
    }
};