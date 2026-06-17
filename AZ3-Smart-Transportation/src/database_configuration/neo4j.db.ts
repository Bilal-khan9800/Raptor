import neo4j, {Driver} from 'neo4j-driver';

// Singleton class for Neo4j driver
export class Neo4jDriver {
    private static instance: Neo4jDriver;
    private readonly driver: Driver;

    private constructor() {
        this.driver = neo4j.driver(
            process.env.NEO4J_HOST!,
            neo4j.auth.basic(process.env.NEO4J_USER!, process.env.NEO4J_PASSWORD!),
            {
                connectionTimeout: 5000,
                connectionAcquisitionTimeout: 60000,
            }
        );
    }

    public static getInstance(): Neo4jDriver {
        if (!Neo4jDriver.instance) {
            Neo4jDriver.instance = new Neo4jDriver();
        }
        return Neo4jDriver.instance;
    }

    public getDriver(): Driver {
        return this.driver;
    }

    public async close(): Promise<void> {
        await this.driver.close();
    }
}

// Export a pre-initialized driver for convenience
export const neo4jDriver = Neo4jDriver.getInstance().getDriver();