'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
    async up(queryInterface, Sequelize) {
        try {
            // Ensure PostGIS extension is enabled
            await queryInterface.sequelize.query(`
                CREATE EXTENSION IF NOT EXISTS postgis;
            `);

            // Add geom column to agency_nodes as nullable
            await queryInterface.addColumn('agency_nodes', 'geom', {
                type: Sequelize.GEOMETRY('POINT', 4326),
                allowNull: true,
            });
            // Add geom column to system_nodes as nullable
            await queryInterface.addColumn('system_nodes', 'geom', {
                type: Sequelize.GEOMETRY('POINT', 4326),
                allowNull: true,
            });

            // Agency update existing records to populate geom where longitude and latitude are not null
            await queryInterface.sequelize.query(`
                UPDATE agency_nodes
                SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
                WHERE longitude IS NOT NULL
                  AND latitude IS NOT NULL;
            `);
            // System update existing records to populate geom where longitude and latitude are not null
            await queryInterface.sequelize.query(`
                UPDATE system_nodes
                SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
                WHERE longitude IS NOT NULL
                  AND latitude IS NOT NULL;
            `);

            // Add GIST index for geom
            await queryInterface.addIndex('agency_nodes', {
                fields: ['geom'],
                name: 'idx_agency_nodes_geom',
                using: 'GIST',
            });
            // Add GIST index for geom
            await queryInterface.addIndex('system_nodes', {
                fields: ['geom'],
                name: 'idx_system_nodes_geom',
                using: 'GIST',
            });

            // Create trigger function to auto-update geom
            await queryInterface.sequelize.query(`
                CREATE OR REPLACE FUNCTION update_agency_nodes_geom()
                RETURNS TRIGGER AS $$
                BEGIN
                    NEW.geom = ST_SetSRID(ST_MakePoint(COALESCE(NEW.longitude, 0), COALESCE(NEW.latitude, 0)), 4326);
                    RETURN NEW;
                END;
                $$ LANGUAGE plpgsql;

                CREATE TRIGGER agency_trigger_update_geom
                BEFORE INSERT OR UPDATE ON agency_nodes
                FOR EACH ROW EXECUTE FUNCTION update_agency_nodes_geom();
            `);
            await queryInterface.sequelize.query(`
                CREATE OR REPLACE FUNCTION update_system_nodes_geom()
                RETURNS TRIGGER AS $$
                BEGIN
                    NEW.geom = ST_SetSRID(ST_MakePoint(COALESCE(NEW.longitude, 0), COALESCE(NEW.latitude, 0)), 4326);
                    RETURN NEW;
                END;
                $$ LANGUAGE plpgsql;

                CREATE TRIGGER system_trigger_update_geom
                BEFORE INSERT OR UPDATE ON system_nodes
                FOR EACH ROW EXECUTE FUNCTION update_system_nodes_geom();
            `);

            // // Modify column to make geom not nullable
            // await queryInterface.changeColumn('agency_nodes', 'geom', {
            //     type: Sequelize.GEOMETRY('POINT', 4326),
            //     allowNull: false,
            // });

        } catch (e) {
            console.error('Migration failed:', e);
            throw e;
        }
    },
    async down(queryInterface, _Sequelize) {
        try {
            // Remove geom column from agency_nodes
            await queryInterface.removeColumn('agency_nodes', 'geom');
        } catch (e) {
            console.error('Down migration failed:', e);
            throw e;
        }
    }
};