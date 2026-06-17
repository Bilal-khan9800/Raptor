// import multer, {Multer} from "multer";
import {Request, Response, Router} from "express";
import {NodeController} from "../controller/node.controller";
import {AZ3StopForm} from "../util/interface.utility";

class NodeRouter {

    private readonly router: Router;
    private nodeController: NodeController;

    // private upload: Multer;

    constructor() {
        // this.upload = multer({storage: multer.memoryStorage()});

        this.nodeController = new NodeController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getNodeRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        // this.router.get("/agency", (req: Request, res: Response) => {
        //     this.nodeController.listAgencyNodes(parseInt(req.query.pageNumber as string, 10) as number,
        //         (req.query.listOutOfServiceNodes === "true") as boolean).then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.get("/list/agency/id", (req: Request, res: Response) => {
        //     this.nodeController.listAgencyNodesById(req.query.idToSearch as string | undefined, parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        this.router.get("/agency", (req: Request, res: Response) => {
            const page = parseInt(req.query.pageNumber as string, 10) || 1;
            const idToSearch = req.query.idToSearch as string | undefined;
            const listOutOfServiceNodes = req.query.listOutOfServiceNodes === "true";
            const searchMode = parseInt(req.query.searchMode as string, 10);
            const validatedSearchMode = ([0, 1, 2].includes(searchMode) ? searchMode : 2) as 0 | 1 | 2;

            this.nodeController
                .listAgencyNodes(page, listOutOfServiceNodes, idToSearch, validatedSearchMode)
                .then((data) => res.status(data.status).json(data.data));
        });

        this.router.patch("/agency/nodeTemplate/:agencyNodeId", (req: Request, res: Response) => {
            this.nodeController.setNodeTemplate(parseInt(req.params.agencyNodeId as string, 10) as number, req.body.nodeTemplateId as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.post("/agency/az", (req: Request, res: Response) => {
            this.nodeController.createAZNode(req.body as AZ3StopForm).then(data => res.status(data.status).json(data.data));
        });

        // this.router.delete("/agency/az", (req: Request, res: Response) => {
        //     this.nodeController.deleteAZNode(req.body as AZ3StopForm).then(data => res.status(data.status).json(data.data));
        // });

        this.router.patch("/system/cuttoff/service/:systemNodeId", (req: Request, res: Response) => {
            this.nodeController.setSystemNodeOutOfService(req.params.systemNodeId as string, req.body.cutOffServiceStart as string | undefined, req.body.cutOffServiceEnd as string | undefined).then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/system/restore/service/:systemNodeId", (req: Request, res: Response) => {
            this.nodeController.setSystemNodeInService(req.params.systemNodeId as string).then(data => res.status(data.status).json(data.data));
        });

        this.router.patch("/status/agency/:id", (req: Request, res: Response) => {
            this.nodeController.toggleAgencyNodeServiceStatus(parseInt(req.params.id as string, 10) as number).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/system", (req: Request, res: Response) => {
            this.nodeController.listSystemNodes(parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/list/system/id", (req: Request, res: Response) => {
            this.nodeController.listSystemNodesById(req.query.systemNodeIdToSearch as string | undefined).then(data => res.status(data.status).json(data.data));
        });

        //
        // this.router.get("/export/csv", (_req: Request, res: Response) => {
        //     this.nodeController.exportNodesToCSV().then((data) => {
        //         res.setHeader("Content-Type", "text/csv");
        //         res.setHeader("Content-Disposition", "attachment; filename='Nodes List.csv'");
        //         res.send(data.data.content);
        //     });
        // });
        //
        // this.router.get("/n2n/export/csv", (_req: Request, res: Response) => {
        //     this.nodeController.exportN2NToCSV().then((data) => {
        //         if (data.status === 200) {
        //             res.setHeader("Content-Type", "application/zip");
        //             res.setHeader("Content-Disposition", "attachment; filename='n2n_dump.zip'");
        //             data.data.zip.pipe(res);
        //             data.data.zip.finalize();
        //         } else {
        //             res.status(data.status).json(data.data);
        //         }
        //     });
        // });
        //
        // this.router.post("/", (req: Request, res: Response) => {
        //     this.nodeController.createNode(req.body as NodeForm, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.patch("/:nodeId", (req: Request, res: Response) => {
        //     this.nodeController.updateNode(parseInt(req.params.nodeId as string, 10) as number, req.body as NodeForm, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.delete("/:nodeId", (req: Request, res: Response) => {
        //     this.nodeController.deleteNode(parseInt(req.params.nodeId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.get("/import/batch/log/name/list", (_req: Request, res: Response) => {
        //     this.nodeController.listLogFileNames().then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.delete("/import/batch/log", (req: Request, res: Response) => {
        //     this.nodeController.deleteLogByName(req.query.fileName as string | undefined).then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.get("/import/batch/log/download", (req: Request, res: Response) => {
        //     this.nodeController.downloadLogFiles(req.query.fileName as string | undefined).then((data) => {
        //         if (data.status === 200) {
        //             res.setHeader("Content-Type", "application/zip");
        //             res.setHeader("Content-Disposition", "attachment; filename='logfiles.zip'");
        //             data.data.zip.pipe(res);
        //             data.data.zip.finalize();
        //         } else {
        //             res.status(data.status).json(data.data);
        //         }
        //     });
        // });
        //
        // this.router.get("/statistics/states", (_req: Request, res: Response) => {
        //     this.nodeController.listDistinctStates().then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.get("/statistics/city", (req: Request, res: Response) => {
        //     this.nodeController.getNodeCountByCityForStateProvince(req.query.stateProvince as string | undefined).then(data => res.status(data.status).json(data.data));
        // });
        //
        // this.router.post("/import/batch", this.upload.single("file"), (req: Request, res: Response) => {
        //     this.nodeController.batchImportNodes(req.file as Express.Multer.File, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
        // });

        this.router.get("/agency/pagecount", (req: Request, res: Response) => {
            this.nodeController.getAgencyNodeCount(
                req.query.idToSearch as string | undefined,
                req.query.listOutOfServiceNodes === "true"
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/system/pagecount", (req: Request, res: Response) => {
            this.nodeController.getSystemNodeCount(req.query.systemNodeIdToSearch as string | undefined).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/agency/node/detach", (req: Request, res: Response) => {
            this.nodeController.detachNode(parseInt(req.query.id as string, 10) as number).then(result => res.status(result.status).json(result.data))
        });

        this.router.delete("/agency/az/delete", (req: Request, res: Response) => {
            this.nodeController.deleteAZNode(parseInt(req.query.id as string, 10) as number).then(result => res.status(result.status).json(result.data))
        });

        this.router.put('/agency/az/edit', (req: Request, res: Response) => {
            this.nodeController.updateAzNode({
                id: (req.body.id as string),
                description: req.body.description as string
            }).then(result => res.status(result.status).json(result.data))
        });

    }
}

export default NodeRouter;