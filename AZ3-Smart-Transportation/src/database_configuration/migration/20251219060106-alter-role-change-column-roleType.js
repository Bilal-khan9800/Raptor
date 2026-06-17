'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, _Sequelize) {
        // Insert SuperAdmin role
        await queryInterface.bulkInsert('roles', [
            {role_type: 'SuperAdmin'}
        ]);

        // Get the role_id of the newly inserted SuperAdmin role
        const [superAdminRoles] = await queryInterface.sequelize.query(
            `SELECT role_id
             FROM roles
             WHERE role_type = 'SuperAdmin' LIMIT 1;`
        );
        // @ts-ignore
        const superAdminRoleId = superAdminRoles[0]?.role_id;

        if (superAdminRoleId) {
            // Update only the admin@az3tech.com user to have the SuperAdmin role_id
            await queryInterface.sequelize.query(
                `UPDATE users
                 SET role_id = :superAdminRoleId
                 WHERE email = :email;`,
                {
                    replacements: {superAdminRoleId, email: 'admin@az3tech.com'}
                }
            );
        }
    }
};
