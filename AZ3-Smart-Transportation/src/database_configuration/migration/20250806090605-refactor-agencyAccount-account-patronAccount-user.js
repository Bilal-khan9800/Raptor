'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();

        try {
            // ==========================================
            // STEP 1: MIGRATE TIME_ZONE TO ACCOUNTS
            // ==========================================
            console.log('Step 1: Moving time_zone from patron/agency accounts to accounts table...');

            // Add time_zone column to accounts table
            await queryInterface.addColumn('accounts', 'time_zone', {
                type: Sequelize.TEXT,
                allowNull: false,
                defaultValue: "America/Los_Angeles"
            }, {transaction});

            // Migrate existing time_zone data from patron_accounts and agency_accounts
            await queryInterface.sequelize.query(`
                UPDATE accounts
                SET time_zone = COALESCE(
                        (SELECT time_zone
                         FROM patron_accounts
                         WHERE patron_accounts.patron_account_id = accounts.patron_account_id),
                        (SELECT time_zone
                         FROM agency_accounts
                         WHERE agency_accounts.agency_account_id = accounts.agency_account_id),
                        'America/Los_Angeles'
                                );
            `, {transaction});

            // Remove time_zone columns from original tables
            await queryInterface.removeColumn('patron_accounts', 'time_zone', {transaction});
            await queryInterface.removeColumn('agency_accounts', 'time_zone', {transaction});

            // ==========================================
            // STEP 2: UPDATE PHONE NUMBER CONSTRAINTS
            // ==========================================
            console.log('Step 2: Updating phone number constraints...');

            // Clean empty phone numbers in agency_accounts (convert empty strings to null)
            await queryInterface.sequelize.query(`
                UPDATE agency_accounts
                SET phone_number = NULL
                WHERE phone_number = '';
            `, {transaction});

            // Update phone_number constraints in patron_accounts (make required and unique)
            await queryInterface.changeColumn('patron_accounts', 'phone_number', {
                type: Sequelize.TEXT,
                allowNull: false,
                unique: true
            }, {transaction});

            // Update phone_number constraints in agency_accounts (keep nullable)
            await queryInterface.changeColumn('agency_accounts', 'phone_number', {
                type: Sequelize.TEXT,
                allowNull: true,
                defaultValue: null
            }, {transaction});

            // ==========================================
            // STEP 3: UPDATE USERS TABLE STRUCTURE
            // ==========================================
            console.log('Step 3: Updating users table structure...');

            // Remove existing primary key constraint
            await queryInterface.removeConstraint('users', 'users_pkey', {transaction});

            // Change email column to non-primary, but keep unique
            await queryInterface.changeColumn('users', 'email', {
                type: Sequelize.TEXT,
                allowNull: false,
                unique: true,
            }, {transaction});

            // ==========================================
            // STEP 4: MIGRATE PROFILE_PIC TO PATRON_ACCOUNTS
            // ==========================================
            console.log('Step 4: Moving profile_picture from users to patron_accounts...');

            // Add profile_pic column to patron_accounts
            await queryInterface.addColumn('patron_accounts', 'profile_picture', {
                type: Sequelize.TEXT,
                allowNull: true,
            }, {transaction});

            // Migrate profile_picture data from users to patron_accounts
            await queryInterface.sequelize.query(`
                UPDATE patron_accounts
                SET profile_picture = (SELECT u.profile_picture
                                       FROM users u
                                                JOIN accounts a ON a.account_id = u.account_id
                                       WHERE a.patron_account_id = patron_accounts.patron_account_id);
            `, {transaction});

            // Remove profile_picture column from users
            await queryInterface.removeColumn('users', 'profile_picture', {transaction});

            // ==========================================
            // STEP 5: HANDLE FOREIGN KEY DEPENDENCIES
            // ==========================================
            console.log('Step 5: Handling foreign key dependencies and updating user_id constraints...');

            // Remove foreign key constraint that depends on users_user_id_key
            await queryInterface.removeConstraint('sessions', 'fk_sessions_userId', {transaction});

            // Remove the existing unique constraint on user_id
            await queryInterface.removeConstraint('users', 'users_user_id_key', {transaction});

            // ==========================================
            // STEP 6: HANDLE FOREIGN KEY DEPENDENCIES
            // ==========================================
            console.log('Step 6: Change default column value for patron_accounts fare_category');

            // First of all set the default value
            await queryInterface.sequelize.query(`
                UPDATE patron_accounts
                SET fare_category = 'Adult'
            `, {transaction});

            await queryInterface.changeColumn('patron_accounts', 'fare_category', {
                type: Sequelize.ENUM('Adult', 'Child', 'Youth/Student', 'Senior', 'Disabled'),
                allowNull: false,
                defaultValue: 'Adult'
            }, {transaction});

            // Commit transaction before constraint operations
            await transaction.commit();

            // ==========================================
            // STEP 7: ADD NEW PRIMARY KEY AND RESTORE FOREIGN KEY
            // ==========================================
            console.log('Step 7: Setting user_id as primary key and restoring foreign key...');

            // Add new primary key constraint (outside transaction as it doesn't support it)
            await queryInterface.addConstraint('users', {
                type: 'primary key',
                fields: ['user_id'],
                name: 'users_pkey'
            });

            // Recreate the foreign key constraint (now referencing the primary key)
            await queryInterface.addConstraint('sessions', {
                type: 'foreign key',
                fields: ['user_id'],
                name: 'fk_sessions_userId',
                references: {
                    table: 'users',
                    field: 'user_id'
                },
                onUpdate: 'CASCADE',
                onDelete: 'CASCADE'
            });

            console.log('Migration completed successfully!');

        } catch (error) {
            // Only rollback if transaction is still active
            console.error('Migration failed:', error);
            await transaction.rollback();
            throw error;
        }
    },

    async down(_queryInterface, _Sequelize) {
    }
};