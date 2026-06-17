import {readFileSync} from "fs";
import path from "path";

export class DocumentationController {
    async getReadmeContent(): Promise<{ status: number; data: any }> {
        try {
            const filePath = path.resolve(__dirname, "../util/documentation/readme_content.md");
            const content = readFileSync(filePath, "utf-8");
            return {status: 200, data: {content}};
        } catch (error: any) {
            return {status: 500, data: {message: error.message || "Failed to load documentation content"}};
        }
    }
}
