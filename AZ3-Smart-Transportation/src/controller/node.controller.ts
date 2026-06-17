import {AZ3StopForm, CustomError} from "../util/interface.utility"
import {NodeService} from "../service/node.service";


export class NodeController {

    private nodeService: NodeService;

    constructor() {
        this.nodeService = new NodeService();
    }

    // async listAgencyNodes(pageNumber: number, listOutOfServiceNodes: boolean): Promise<any> {
    //     try {
    //         if (!pageNumber || pageNumber < 0) {
    //             return {status: 422, data: {message: "Invalid page number"}};
    //         }
    //         return await this.nodeService.listAgencyNodes(pageNumber, listOutOfServiceNodes);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }
    //
    // async listAgencyNodesById(idToSearch: string | undefined, pageNumber: number): Promise<any> {
    //     if (!idToSearch || !/^[a-zA-Z0-9_-]+$/.test(idToSearch)) {
    //         return {status: 422, data: {message: "Invalid data"}};
    //     }
    //
    //     try {
    //         return await this.nodeService.listAgencyNodesById(idToSearch, pageNumber);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return {status: error.statusCode, data: {message: error.message}};
    //         }
    //         return {status: 500, data: {message: error.message}};
    //     }
    // }

    async listAgencyNodes(
        pageNumber: number,
        listOutOfServiceNodes: boolean,
        idToSearch?: string,
        searchMode: 0 | 1 | 2 = 2
    ): Promise<{ status: number; data: unknown }> {
        try {
            if (!pageNumber || pageNumber < 0) {
                return {status: 422, data: {message: "Invalid page number"}};
            }

            if (idToSearch && !/^[a-zA-Z0-9_-]+$/.test(idToSearch)) {
                return {status: 422, data: {message: "Invalid data"}};
            }

            if (![0, 1, 2].includes(searchMode)) {
                return {status: 422, data: {message: "Invalid searchMode. Must be 0, 1, or 2"}};
            }

            return await this.nodeService.listAgencyNodes(
                pageNumber,
                listOutOfServiceNodes,
                idToSearch,
                searchMode
            );
        } catch (error: unknown) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            const message = error instanceof Error ? error.message : "Unexpected error";
            return {status: 500, data: {message}};
        }
    }


    async listSystemNodes(pageNumber: number): Promise<any> {
        try {
            if (!pageNumber || pageNumber < 0) {
                return {status: 422, data: {message: "Invalid page number"}};
            }
            return await this.nodeService.listSystemNodes(pageNumber);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async listSystemNodesById(systemNodeIdToSearch: string | undefined): Promise<any> {
        if (!systemNodeIdToSearch || !/^[0-9a-fA-F-]{36}$/.test(systemNodeIdToSearch)) {
            return {status: 422, data: {message: "Invalid data"}};
        }
        try {
            return await this.nodeService.listSystemNodesById(systemNodeIdToSearch);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async toggleAgencyNodeServiceStatus(id: number): Promise<any> {
        try {
            if (!id) {
                throw new CustomError("Invalid agency node id", 400);
            }
            return await this.nodeService.toggleAgencyNodeServiceStatus(id);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    //
    // async createNode(nodeData: NodeForm, sessionToken: string): Promise<any> {
    //     const requiredFields: (keyof NodeForm)[] = ["location", "address", "city", "stateProvince", "zipPostalCode", "nodeTypeId"
    //         // , "riderTransitTime", "driverTransitTime"
    //     ];
    //     const missingFields = requiredFields.filter(field => !(field in nodeData));
    //
    //     if (missingFields.length > 0) {
    //         return { status: 422, data: { message: "Invalid Data" } };
    //     }
    //     if (!nodeData.address || !nodeData.city || !nodeData.stateProvince || !nodeData.nodeTypeId) {
    //         return { status: 422, data: { message: "Missing Required Columns" } };
    //     }
    //     try {
    //         return await this.nodeService.createNode(nodeData, sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async updateNode(nodeId: number, nodeData: NodeForm, sessionToken: string): Promise<any> {
    //     const requiredFields: (keyof NodeForm)[] = ["location", "nodeTypeId", "address", "city", "stateProvince", "zipPostalCode", "riderTransitTime", "driverTransitTime"];
    //     const missingFields = requiredFields.filter(field => !(field in nodeData));
    //
    //     if (missingFields.length > 0) {
    //         return { status: 422, data: { message: "Invalid Data" } };
    //     }
    //     if (!nodeData.address || !nodeData.city || !nodeData.stateProvince || !nodeData.nodeTypeId) {
    //         return { status: 422, data: { message: "Missing Required Columns" } };
    //     }
    //     try {
    //         return await this.nodeService.updateNode(nodeId, nodeData, sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async deleteNode(nodeId: number): Promise<any> {
    //     try {
    //         return await this.nodeService.deleteNodeById(nodeId);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async exportNodesToCSV(): Promise<any> {
    //     try {
    //         return await this.nodeService.exportNodesToCSV();
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async exportN2NToCSV(): Promise<any> {
    //     try {
    //         return await this.nodeService.exportN2NToCSV();
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async listLogFileNames(): Promise<any> {
    //     try {
    //         return await this.nodeService.listLogFileNames();
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async deleteLogByName(fileName: string | undefined): Promise<any> {
    //     if (!fileName) {
    //         return { status: 422, data: { message: "Invalid file name" } };
    //     }
    //     try {
    //         return await this.nodeService.deleteLogByName(fileName);
    //
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async downloadLogFiles(fileName: string | undefined): Promise<any> {
    //     if (!fileName) {
    //         return { status: 422, data: { message: "Invalid file name" } };
    //     }
    //     try {
    //         return await this.nodeService.downloadLogFiles(fileName);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async listDistinctStates(): Promise<any> {
    //     try {
    //         return await this.nodeService.listDistinctStates();
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async getNodeCountByCityForStateProvince(stateProvince: string | undefined): Promise<any> {
    //     if (!stateProvince) {
    //         return { status: 422, data: { message: "Invalid data" } };
    //     }
    //     try {
    //         return await this.nodeService.getNodeCountByCityForStateProvince(stateProvince);
    //     } catch (error: any) {
    //
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async batchImportNodes(fileToImport: Express.Multer.File, sessionToken: string): Promise<any> {
    //     if (!fileToImport) {
    //         return { status: 400, data: { message: "No file uploaded for batch import" } }
    //     }
    //     if (!(["text/csv", "application/vnd.ms-excel"].includes(fileToImport.mimetype))) {
    //         return { status: 422, data: { message: "Unsupported file type" } }
    //     }
    //     try {
    //         return await this.nodeService.batchImportNodes(fileToImport, sessionToken);
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: error.statusCode, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }
    //
    // async getNodesInAreaOfInterest(upperLeftCorner: string, lowerLeftCorner: string, upperRightCorner: string, lowerRightCorner: string): Promise<any> {
    //     if (!upperLeftCorner.trim() || !lowerLeftCorner.trim() || !upperRightCorner.trim() || !lowerRightCorner.trim()) {
    //         return { status: 200, data: { message: "Invalid data" } }
    //     }
    //
    //     try {
    //         return await this.nodeService.getNodesInAreaOfInterest(upperLeftCorner.split(",").map(coordinate => parseFloat(coordinate)), lowerLeftCorner.split(",").map(coordinate => parseFloat(coordinate)), upperRightCorner.split(",").map(coordinate => parseFloat(coordinate)), lowerRightCorner.split(",").map(coordinate => parseFloat(coordinate)));
    //     } catch (error: any) {
    //         if (error instanceof CustomError) {
    //             return { status: 200, data: { message: error.message } };
    //         }
    //         return { status: 500, data: { message: error.message } };
    //
    //         return { status: 500, data: { message: error.message } };
    //     }
    // }

    async getAgencyNodeCount(idToSearch: string | undefined, listOutOfServiceNodes: boolean): Promise<any> {
        if (idToSearch && !/^[a-zA-Z0-9_-]+$/.test(idToSearch)) {
            return {status: 422, data: {message: "Invalid data"}};
        }
        try {
            return await this.nodeService.getAgencyNodeCount(idToSearch, listOutOfServiceNodes);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getSystemNodeCount(systemNodeIdToSearch: string | undefined): Promise<any> {
        if (systemNodeIdToSearch && !/^[0-9a-fA-F-]{36}$/.test(systemNodeIdToSearch)) {
            return {status: 422, data: {message: "Invalid data"}};
        }

        try {
            return await this.nodeService.getSystemNodeCount(systemNodeIdToSearch);
        } catch (error: any) {
            // console.log(error)
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async createAZNode(az3StopFormData: AZ3StopForm): Promise<any> {
        const requiredFields: (keyof AZ3StopForm)[] = [
            "agencyNodeId",
            "agencyNodeName",
            "latitude",
            "longitude",
            "agencyNodeType"
        ];
        const missingFields = requiredFields.filter(field => !(field in az3StopFormData));

        if (missingFields.length > 0) {
            return {status: 422, data: {message: "Invalid Data"}};
        }

        try {
            return await this.nodeService.createAZNode(az3StopFormData);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async setSystemNodeOutOfService(systemNodeId: string | undefined, cutOffServiceStart: string | undefined, cutOffServiceEnd: string | undefined): Promise<any> {
        if (!cutOffServiceStart || !cutOffServiceEnd || !systemNodeId) {
            return {status: 422, data: {message: "Invalid Data"}};
        }
        try {
            return await this.nodeService.setSystemNodeOutOfService(systemNodeId, cutOffServiceStart, cutOffServiceEnd);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async setSystemNodeInService(systemNodeId: string | undefined): Promise<any> {
        if (!systemNodeId) {
            return {status: 422, data: {message: "Invalid Data"}};
        }
        try {
            return await this.nodeService.setSystemNodeInService(systemNodeId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async setNodeTemplate(agencyNodeId: number | undefined, nodeTemplateId: string | undefined): Promise<any> {
        if (!agencyNodeId || !nodeTemplateId) {
            return {status: 422, data: {message: "Invalid Data"}};
        }
        try {
            return await this.nodeService.setNodeTemplate(agencyNodeId, nodeTemplateId);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async detachNode(id: number): Promise<{ status: number; data: any }> {
        if (!id) {
            return {status: 422, data: {message: "Invalid node id"}};
        }

        try {
            return await this.nodeService.detachNode(id);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteAZNode(id: number): Promise<{ status: number; data: any }> {
        if (!id) {
            return {status: 422, data: {message: "Invalid data"}};
        }

        try {
            const serviceResult = await this.nodeService.deleteAZNode(id);

            if (serviceResult.success) {
                return {status: 200, data: {message: serviceResult.message}};
            } else {
                return {status: 400, data: {message: serviceResult.message}};
            }
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async updateAzNode(node: { id: string; description: string }): Promise<any> {
        if (!node?.id || !node?.description) {
            return {status: 422, data: {message: "Invalid data: Missing ID or description"}};
        }

        try {
            const serviceResult = await this.nodeService.updateAzNode(node);

            if (serviceResult.status === 200) {
                return {status: 200, data: {message: serviceResult.message}};
            } else {
                return {status: 400, data: {message: serviceResult.message}};
            }
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: "Internal server error"}};
        }
    }


}