'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.removeColumn('otps', 'otp_code');

        await queryInterface.renameColumn('otps', 'expires_at', 'sent_at');

        await queryInterface.changeColumn('otps', 'sent_at', {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
        });
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.changeColumn('otps', 'sent_at', {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.literal("CURRENT_TIMESTAMP + INTERVAL '5 minutes'"),
        });

        await queryInterface.renameColumn('otps', 'sent_at', 'expires_at');

        await queryInterface.addColumn('otps', 'otp_code', {
            type: Sequelize.TEXT,
            allowNull: false,
            defaultValue: '',
        });
    }
};
