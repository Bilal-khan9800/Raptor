'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, _Sequelize) {
        // Create roles
        await queryInterface.bulkInsert('roles', [
            {role_type: 'Admin'},
            {role_type: 'PatronAdmin'},
            {role_type: 'AgencyAdmin'},
            {role_type: 'Patron'},
            {role_type: 'Agency'}
        ]);

        // Create agency account
        await queryInterface.bulkInsert('agency_accounts', [
            {
                agency_account_id: 'AZ',
                agency_name: 'AZ3 Smart Transportation',
                time_zone: 'America/Los_Angeles',
                last_updated_date: new Date(),
            }
        ]);

        await queryInterface.bulkInsert('accounts', [
            {
                agency_account_id: 'AZ'
            }
        ]);

        // 3. Fetch the account ID using a raw query
        const [accounts] = await queryInterface.sequelize.query(
            `SELECT account_id
             FROM accounts
             WHERE agency_account_id = 'AZ' LIMIT 1;`
        );
        // @ts-ignore
        const accountId = accounts[0]?.account_id;
        // Create admin user
        await queryInterface.bulkInsert('users', [
            {
                email: 'admin@az3tech.com',
                password: '$2b$10$BxE0MQNNsT8Lh2OT/fuJh.ed80N2c/4aDI.GoFZ1kT7j7Lh0gWnyW',
                role_id: 1
            },
            {
                email: 'az3@az3tech.com',
                password: '$2b$10$BxE0MQNNsT8Lh2OT/fuJh.ed80N2c/4aDI.GoFZ1kT7j7Lh0gWnyW',
                role_id: 3,
                account_id: accountId
            }
        ]);
    },

    async down(queryInterface, _Sequelize) {
        await queryInterface.bulkDelete('users', {
            email: ['admin@az3tech.com', 'az3@az3tech.com']
        });
        await queryInterface.bulkDelete('roles', {
            role_type: ['Admin', 'PatronAdmin', 'AgencyAdmin', 'Patron', 'Agency']
        });
        await queryInterface.bulkDelete('accounts', {
            agency_account_id: 'AZ'
        });
        await queryInterface.bulkDelete('agency_accounts', {
            agency_account_id: 'AZ'
        });
    }
};
