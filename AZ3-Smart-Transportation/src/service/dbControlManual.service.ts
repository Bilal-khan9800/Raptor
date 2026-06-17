import {CustomError} from "../util/interface.utility";
import * as fsSync from "fs/promises";
import * as path from "path";

export class DBControlManualService {

    constructor() {
        // Intentionally left blank for now.
        // Business logic will be added later as per requirements.
    }

    /**
     * Fetch manual content for a given manual type.
     */
    async getManual(manualType: string): Promise<any> {
        if (!manualType || !manualType.trim()) {
            throw new CustomError("Invalid manual type", 422);
        }

        const sanitizedManualType = manualType.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
        const baseDir = path.join(__dirname, "..", "util", "logs", "dbControlManuals");
        const filePath = path.join(baseDir, `${sanitizedManualType}.txt`);

        // Ensure directory exists (will create full path if missing)
        await fsSync.mkdir(baseDir, {recursive: true});

        let manualContent = "";
        try {
            manualContent = await fsSync.readFile(filePath, {encoding: "utf-8"});
        } catch (error: any) {
            // If file doesn't exist, create it empty and return ""
            if (error && error.code === "ENOENT") {
                await fsSync.writeFile(filePath, "", {encoding: "utf-8"});
                manualContent = "";
            } else {
                throw new CustomError("Unable to read manual content", 500);
            }
        }

        return {
            status: 200,
            data: {
                manualType,
                manualContent
            }
        };
    }

    /**
     * Save or update manual content for a given manual type.
     */
    async saveManual(manualType: string, manualContent: string): Promise<any> {
        const sanitizedManualType = manualType.trim().replace(/[^a-zA-Z0-9_-]/g, "_");
        const baseDir = path.join(__dirname, "..", "util", "logs", "dbControlManuals");
        const filePath = path.join(baseDir, `${sanitizedManualType}.txt`);

        // Ensure directory exists
        await fsSync.mkdir(baseDir, {recursive: true});

        // Overwrite file content with the new manual text
        await fsSync.writeFile(filePath, manualContent, {encoding: "utf-8"});

        return {
            status: 200,
            data: {
                message: "Manual content saved successfully",
                manualType,
                manualContent
            }
        };
    }
}


