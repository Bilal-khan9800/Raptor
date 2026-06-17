import {CustomError, NodeTemplateDto, NodeTemplateForm} from "../util/interface.utility";
import {NodeTemplateRepository} from "../database_configuration/repository/nodeTemplate.repository";


export class NodeTemplateService {

    private nodeTemplateRepository: NodeTemplateRepository;

    constructor() {
        this.nodeTemplateRepository = new NodeTemplateRepository();
    }

    async listNodeTemplates(pageNumber: number | null): Promise<Record<string, any>> {
        const searchConditions: Record<string, any> = {
            where: {},
            order: [["nodeTemplateId", "ASC"]],
        };
        if (pageNumber) {
            searchConditions["limit"] = 10;
            searchConditions["offset"] = (pageNumber - 1) * 10;
        }
        const nodeTemplateList: NodeTemplateDto[] = await this.nodeTemplateRepository.findNodeTemplates(searchConditions);

        if (nodeTemplateList.length < 1) {
            throw new CustomError("No Node Template Found", 404);
        }

        return {status: 200, data: {nodeTemplates: nodeTemplateList}};
    }

    async getNodeTemplatesCount(): Promise<any> {
        let nodeTemplatesCount: number;

        nodeTemplatesCount = await this.nodeTemplateRepository.countNodeTemplates({});

        return {status: 200, data: {nodeTemplatesCount: nodeTemplatesCount}};
    }

    async updateNodeTemplate(nodeTemplateId: string, nodeTemplateData: NodeTemplateForm): Promise<Record<string, any>> {
        const nodeTemplate: NodeTemplateDto | null = await this.nodeTemplateRepository.findNodeTemplate({where: {nodeTemplateId}});

        if (!nodeTemplate) {
            throw new CustomError("Node template does not exist", 404);
        }

        await this.nodeTemplateRepository.updateNodeTemplate({

            riderTransitTime: nodeTemplateData.riderTransitTime,
            driverTransitTime: nodeTemplateData.driverTransitTime,
            priority: nodeTemplateData.priority,
            description: nodeTemplateData.description

        }, {
            nodeTemplateId: nodeTemplateId
        });

        return {status: 200, data: {message: "Node Template Updated Successfully"}}
    }

    async createNodeTemplate(nodeTemplateData: NodeTemplateForm): Promise<Record<string, any>> {

        await this.nodeTemplateRepository.createNodeTemplate({

            riderTransitTime: nodeTemplateData.riderTransitTime,
            driverTransitTime: nodeTemplateData.driverTransitTime,
            priority: nodeTemplateData.priority,
            description: nodeTemplateData.description

        }, {});

        return {status: 200, data: {message: "Node Template created Successfully"}}
    }

    async batchImportNodeTemplates(
        nodeTemplatesToCreate: Array<Record<string, any>>,
    ): Promise<Record<string, any>> {

        const parseIntSafe = (value: any): number =>
            Number.isNaN(parseInt(value, 10)) ? -1 : parseInt(value, 10);

        const validTemplates = nodeTemplatesToCreate
            .filter(t =>
                parseIntSafe(t["Rider Transit Time"]) > -1 &&
                parseIntSafe(t["Driver Transit Time"]) > -1 &&
                parseIntSafe(t["Priority"]) > -1
            )
            .map(t => ({
                description: t["Description"],
                riderTransitTime: parseIntSafe(t["Rider Transit Time"]),
                driverTransitTime: parseIntSafe(t["Driver Transit Time"]),
                priority: parseIntSafe(t["Priority"]),
            }));

        if (validTemplates.length === 0) {
            return {
                status: 400,
                data: {message: "No valid node templates to import."}
            };
        }

        await this.nodeTemplateRepository.batchImportNodeTemplates(validTemplates, {});

        return {
            status: 200,
            data: {message: "Node template batch imported successfully."}
        };
    }

    async deleteNodeTemplate(nodeTemplateId: string): Promise<Record<string, any>> {
        if (nodeTemplateId === "0198e0c5-78d2-714d-90ec-c899a16365eb") {
            throw new CustomError("Can't delete default node template", 422);
        }
        const nodeTemplate: NodeTemplateDto | null = await this.nodeTemplateRepository.findNodeTemplate({where: {nodeTemplateId}});

        if (!nodeTemplate) {
            throw new CustomError("Node template does not exist", 404);
        }

        const deletedCount: number = await this.nodeTemplateRepository.deleteNodeTemplate({
            where: {
                nodeTemplateId: nodeTemplateId
            }
        });

        if (deletedCount > 0) {
            return {status: 200, data: {message: "Node Template deleted Successfully"}}
        }
        return {status: 409, data: {message: "Unable to delete node template "}}
    }

}