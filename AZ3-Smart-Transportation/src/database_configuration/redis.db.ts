import Redis from "ioredis";
import dotenv from "dotenv";

dotenv.config({quiet: true});

class KeyDB {
    private static instance: KeyDB;
    private client: Redis;

    private constructor() {
        this.client = new Redis({
            host: process.env.KEYDB_HOST,
            port: parseInt(process.env.KEYDB_PORT || "6380"),
            password: process.env.KEYDB_PASSWORD,
            ...(process.env.IS_PROD === "true" && {
                    tls: {
                        rejectUnauthorized: true,
                    }
                }
            ),
            retryStrategy: (times) => Math.min(times * 100, 2000),
            maxRetriesPerRequest: 5
        });
    }

    public static getInstance(): KeyDB {
        if (!KeyDB.instance) {
            KeyDB.instance = new KeyDB();
        }
        return KeyDB.instance;
    }

    async set(key: string, value: string, expiry: number | null = null
              // Math.floor(Date.now() / 1000) + 3600
    ): Promise<void> {
        if (expiry !== null) {
            await this.client.set(key, value, "EXAT", expiry);

        } else {
            await this.client.set(key, value);
        }
    }

    async get(key: string): Promise<string | null> {
        return this.client.get(key);
    }

    async delete(key: string): Promise<number> {
        return this.client.del(key);
    }

    async flush(): Promise<string> {
        return this.client.flushall();
    }

    async keys(pattern: string = "*"): Promise<string[]> {
        return this.client.keys(pattern);
    }

    async expire(key: string, seconds: number): Promise<void> {
        await this.client.expire(key, seconds);
    }
}

export default KeyDB.getInstance();
