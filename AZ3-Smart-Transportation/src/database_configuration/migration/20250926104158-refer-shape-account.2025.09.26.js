'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        const transaction = await queryInterface.sequelize.transaction();
        try {
            await queryInterface.addColumn(
                'shapes',
                'account_id',
                {
                    type: Sequelize.INTEGER,
                    allowNull: true,
                },
                {transaction}
            );

            await queryInterface.sequelize.query(
                `UPDATE shapes AS s
                 SET account_id = a.account_id FROM accounts AS a
                 WHERE a.agency_account_id = s.agency_account_id`,
                {transaction}
            );

            const [results] = await queryInterface.sequelize.query(
                `SELECT COUNT(*) ::int AS count
                 FROM shapes
                 WHERE account_id IS NULL`,
                {transaction}
            );
            //@ts-ignore
            if (results[0]?.count > 0) {
                throw new Error('Cannot migrate shapes: one or more rows could not be mapped to an account');
            }

            await queryInterface.removeConstraint('shapes', 'fk_shapes_agencyAccountId', {transaction});
            await queryInterface.removeIndex('shapes', 'unique_shapes_shapeId_agencyAccountId', {transaction});

            await queryInterface.changeColumn(
                'shapes',
                'account_id',
                {
                    type: Sequelize.INTEGER,
                    allowNull: false,
                },
                {transaction}
            );

            await queryInterface.addConstraint('shapes', {
                fields: ['account_id'],
                type: 'foreign key',
                name: 'fk_shapes_accountId',
                references: {
                    table: 'accounts',
                    field: 'account_id',
                },
                onDelete: 'CASCADE',
                onUpdate: 'CASCADE',
                transaction,
            });

            await queryInterface.addIndex(
                'shapes',
                ['shape_id', 'account_id'],
                {
                    unique: true,
                    name: 'unique_shapes_shapeId_accountId',
                    transaction,
                }
            );

            await queryInterface.removeColumn('shapes', 'agency_account_id', {transaction});

            await transaction.commit();
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    },

    async down(_queryInterface, _Sequelize) {
    }
};
