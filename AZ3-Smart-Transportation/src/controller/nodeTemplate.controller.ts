import {CustomError, NodeTemplateForm} from "../util/interface.utility"
import {NodeTemplateService} from "../service/nodeTemplate.service";
import {isValidFileHeader, parseCSV} from "../util/helper.utility";


export class NodeTemplateController {

    private nodeTemplateService: NodeTemplateService;

    constructor() {
        this.nodeTemplateService = new NodeTemplateService();
    }

    async listNodeTemplates(pageNumber: number | null): Promise<any> {
        try {
            // if (!pageNumber || pageNumber < 0) {
            //     return { status: 422, data: { message: "Invalid page number" } };
            // }
            return await this.nodeTemplateService.listNodeTemplates(pageNumber);
        } catch (error: any) {
            // console.log(error);
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getNodeTemplatesCount(): Promise<any> {
        try {
            return await this.nodeTemplateService.getNodeTemplatesCount();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async updateNodeTemplate(nodeTemplateId: string, nodeTemplateData: NodeTemplateForm): Promise<any> {
        const requiredFields: (keyof NodeTemplateForm)[] = ["riderTransitTime", "driverTransitTime", "priority"];
        const missingFields = requiredFields.filter(field => !(field in nodeTemplateData));

        if (missingFields.length > 0 || nodeTemplateData.riderTransitTime < 0 || nodeTemplateData.driverTransitTime < 0 || nodeTemplateData.priority < 0) {
            return {status: 422, data: {message: "Invalid Data"}};
        }
        try {
            return await this.nodeTemplateService.updateNodeTemplate(nodeTemplateId, nodeTemplateData);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async createNodeTemplate(nodeTemplateData: NodeTemplateForm): Promise<any> {
        const requiredFields: (keyof NodeTemplateForm)[] = ["riderTransitTime", "driverTransitTime", "priority"];
        const missingFields = requiredFields.filter(field => !(field in nodeTemplateData));

        if (missingFields.length > 0 || nodeTemplateData.riderTransitTime < 0 || nodeTemplateData.driverTransitTime < 0 || nodeTemplateData.priority < 0) {
            return {status: 422, data: {message: "Invalid Data"}};
        }
        try {
            return await this.nodeTemplateService.createNodeTemplate(nodeTemplateData);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async batchImportNodeTemplates(nodeTemplatesToCreate: Express.Multer.File): Promise<any> {
        if (!nodeTemplatesToCreate) {
            return {status: 400, data: {message: "No file given for user invite"}};
        }

        const allowedMimeTypes = [
            "text/csv", "text/x-csv", "application/csv", "application/x-csv",
            "text/comma-separated-values", "application/vnd.ms-excel", "text/plain"
        ];

        if (!allowedMimeTypes.includes(nodeTemplatesToCreate.mimetype)) {
            return {status: 422, data: {message: "Unsupported file type"}};
        }

        if (!isValidFileHeader(nodeTemplatesToCreate.buffer, ["Description", "Rider Transit Time", "Driver Transit" +
        " Time", "Priority"])) {
            return {status: 422, data: {message: "Invalid sheet columns"}};
        }

        let parsedNodeTemplates: Array<Record<string, any>>;
        try {
            parsedNodeTemplates = await parseCSV(nodeTemplatesToCreate.buffer);
        } catch (error: any) {
            return {status: 400, data: {message: "Error parsing CSV file"}};
        }

        try {
            return await this.nodeTemplateService.batchImportNodeTemplates(parsedNodeTemplates);
        } catch (error: any) {
            return {
                status: error instanceof CustomError ? error.statusCode : 500,
                data: {
                    message: error.message || "Error during batch invite",
                }
            };
        }
    }

    async deleteNodeTemplate(nodeTemplateId: string | null): Promise<any> {
        if (!nodeTemplateId) {
            return {status: 422, data: {message: "Invalid node template id"}};
        }
        try {
            return await this.nodeTemplateService.deleteNodeTemplate(nodeTemplateId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }

    }
}