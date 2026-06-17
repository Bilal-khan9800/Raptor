// import multer, {Multer} from "multer";
import {Request, Response, Router} from "express";
import {TripController} from "../controller/trip.controller";
import {Coordinate, SearchType} from "../util/interface.utility";
import {AuthMiddleware} from "../middleware/auth.middleware";
import {buildGenerateFlexRouteDto} from "../middleware/trip.middleware";

// import { RouteOption } from "../util/interface.utility";

class TripRouter {

    private readonly router: Router;
    private tripController: TripController;

    // private upload: Multer;

    constructor() {
        // this.upload = multer({storage: multer.memoryStorage()});

        this.tripController = new TripController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getTripRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/", (_req: Request, res: Response) => {
            this.tripController.listTrips(
                parseInt(_req.query.pageNumber as string, 10) as number,
                _req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string,
                parseInt(_req.query.routeId as string, 10) as number,
                parseInt(_req.query.getCurrentTrips as string, 10) as number,
                _req.query.agencyTripId as string | undefined,
                parseInt(_req.query.agencyNodeId as string, 10) as number
            ).then(data => {
                if (data.file) {
                    // Send JSON data with a link to download the file
                    res.status(data.status).json({
                        ...data.data,
                        downloadLink: `/download-file?fileContent=${encodeURIComponent(data.file)}`
                    });
                } else {
                    res.status(data.status).json(data.data);
                }
            });
        });

        // this.router.post("/filter/purge/:id", (req: Request, res: Response) => {
        //     this.tripController.deleteRoutesByFilters(req.body as FilterForm, parseInt(req.params.id as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/list/:id", (req: Request, res: Response) => {
        //     this.tripController.listRoutesByDriverId(parseInt(req.params.id as string, 10) as number, parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.delete("/tags", (req: Request, res: Response) => {
        //     this.tripController.deleteRouteByTags(req.query.tagListStr as string | undefined).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.delete("/:drouteId", (req: Request, res: Response) => {
        //     this.tripController.deleteRouteById(parseInt(req.params.drouteId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/tags", (_req: Request, res: Response) => {
        //     this.tripController.getRouteDistinctTagList().then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/test", (req: Request, res: Response) => {
        //     this.tripController.test().then(data => res.status(data.status).json(data.data));
        // });

        this.router.get("/pagecount", (_req: Request, res: Response) => {
            this.tripController.getTripPageCount(
                parseInt(_req.query.routeId as string, 10) as number,
                parseInt(_req.query.getCurrentTrips as string, 10) as number,
                _req.query.agencyTripId as string | undefined,
                parseInt(_req.query.agencyNodeId as string, 10) as number
            ).then(data => res.status(data.status).json(data.data));
        });

        // this.router.post("/import/batch", this.upload.single("file"), (req: Request, res: Response) => {
        //     this.tripController.batchImportRoutes(req.file as Express.Multer.File, parseInt(req.body.accountId as string) as number | undefined, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string, req.body.isCsvResourceId as string).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.post("/import/transit", AuthMiddleware.ensureCommercialTransitSuperAdmin, this.upload.single("file"), (req: Request, res: Response) => {
        //     this.tripController.transitImportRoutes(req.file as Express.Multer.File, req.body.scheduledWeekdays as string | undefined, req.body.scheduledStartDate as string | undefined, req.body.scheduledEndDate as string | undefined, parseInt(req.body.accountId as string) as number | undefined, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
        // });

        this.router.get("/log", (_req: Request, res: Response) => {
            this.tripController.listLogFileNames(
                // req.query.fileGroupName as string, req.query.fileMimeType as string
            ).then(data => res.status(data.status).json(data.data));
        });

        this.router.delete("/log", (req: Request, res: Response) => {
            this.tripController.deleteLogByName(req.query.fileName as string | undefined).then(data => res.status(data.status).json(data.data));
        });

        this.router.get("/log/download", (req: Request, res: Response) => {
            // this.tripController.downloadLogFiles(
            //     req.query.fileName as string | undefined,
            //     // req.query.fileGroupName as string, req.query.fileMimeType as string
            // ).then((data) => {
            //     if (data.status === 200) {
            //         res.setHeader("Content-Type", "application/zip");
            //         res.setHeader("Content-Disposition", "attachment; filename='logfiles.zip'");
            //         data.data.zip.pipe(res);
            //         data.data.zip.finalize();
            //     } else {
            //         res.status(data.status).json(data.data);
            //     }
            // });
            // const result = await
            this.tripController.downloadLogFiles(req.query.fileName as string).then(result => {
                if (result.status === 200) {
                    res.status(result.status).set(result.data.headers)
                        .send(result.data.file);
                } else {
                    res.status(result.status).json(result.data.message)
                }
            });
        });

        // this.router.get("/node/betweentime", (req: Request, res: Response) => {
        //     this.tripController.displayRoutesAtNodeBetweenTimeFrame(
        //         parseInt(req.query.nodeId as string, 10) as number,
        //         req.query.departureDateTimeWindow as string,
        //         parseInt(req.query.departureFlexibility as string, 10),
        //         parseInt(req.query.isPartial as string, 10),
        //         parseInt(req.query.timeLimit as string, 10),
        //         req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string
        //     ).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/match/strategy", (req: Request, res: Response) => {
        //     this.tripController.findMatchingRoutes(
        //         parseFloat(req.query.originLatitude as string),
        //         parseFloat(req.query.originLongitude as string),
        //         parseFloat(req.query.destinationLatitude as string),
        //         parseFloat(req.query.destinationLongitude as string),
        //         req.query.departureTime as string,
        //         parseInt(req.query.departureFlexibility as string, 10) as number,
        //         req.query.riderOriginAddress as string,
        //         req.query.riderDestinationAddress as string,
        //         req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string,
        //         req.query.requestType as string,
        //         parseInt(req.query.rrouteId as string) as number
        //     ).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/analytics/capacity", (req: Request, res: Response) => {
        //     this.tripController.calculateCapacityAnalytics(
        //         req.query.startDateTimeRange as string,
        //         req.query.endDateTimeRange as string
        //     ).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/node/riders/routes", (req: Request, res: Response) => {
        //     this.tripController.getRidersScheduledOnNode(parseInt(req.query.nodeId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.post("/requested/detail", (req: Request, res: Response) => {
        //     this.tripController.requestedRouteOptionDetail(req.body as RouteOption, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string,).then(data => res.status(data.status).json(data.data));
        // });

        this.router.get("/match/strategy", (req: Request, res: Response) => {
            const parseNullableInt = (value: unknown): number | null => {
                const parsed = parseInt(value as string, 10);
                return Number.isFinite(parsed) ? parsed : null;
            };

            const parseNullableFloat = (value: unknown): number | null => {
                const parsed = parseFloat(value as string);
                return Number.isFinite(parsed) ? parsed : null;
            };

            const originNodeId = parseNullableInt(req.query.originNodeId);
            const destinationNodeId = parseNullableInt(req.query.destinationNodeId);
            const originAuxiliaryNodeId = parseNullableInt(req.query.originAuxiliaryNodeId);
            const destinationAuxiliaryNodeId = parseNullableInt(req.query.destinationAuxiliaryNodeId);

            const resolvedOriginSearchBasis: SearchType = originNodeId != null ? SearchType.AgencyNode : SearchType.Address;
            const resolvedDestinationSearchBasis: SearchType = destinationNodeId != null ? SearchType.AgencyNode : SearchType.Address;

            const requestUrl = `${req.protocol}://${req.get("host")}${req.originalUrl}`;
            const originUsesNode = originNodeId != null || parseNullableInt(req.query.originAgencyNodeId) != null;
            const destinationUsesNode = destinationNodeId != null || parseNullableInt(req.query.destinationAgencyNodeId) != null;

            console.log("[TripSearch][RequestURL]", requestUrl);
            console.log("[TripSearch][SearchMode]", {
                originMode: originUsesNode ? "AgencyNode" : "Address",
                destinationMode: destinationUsesNode ? "AgencyNode" : "Address",
                originNodeId,
                destinationNodeId,
                originAgencyNodeId: req.query.originAgencyNodeId ?? null,
                destinationAgencyNodeId: req.query.destinationAgencyNodeId ?? null,
                resolvedOriginSearchBasis: SearchType[resolvedOriginSearchBasis],
                resolvedDestinationSearchBasis: SearchType[resolvedDestinationSearchBasis],
            });
            console.log("[TripSearch][ExtraWalkBySide]", {
                useOriginAddressWalk: !originUsesNode,
                useDestinationAddressWalk: !destinationUsesNode,
            });


            this.tripController.findMatchingTrips(
                {
                    latitude: parseNullableFloat(req.query.originLatitude) as number,
                    longitude: parseNullableFloat(req.query.originLongitude) as number
                } as Coordinate,
                {
                    latitude: parseNullableFloat(req.query.originAuxiliaryLatitude) as number | null,
                    longitude: parseNullableFloat(req.query.originAuxiliaryLongitude) as number | null
                } as Coordinate,

                {
                    latitude: parseNullableFloat(req.query.destinationLatitude) as number,
                    longitude: parseNullableFloat(req.query.destinationLongitude) as number
                } as Coordinate,
                {
                    latitude: parseNullableFloat(req.query.destinationAuxiliaryLatitude) as number | null,
                    longitude: parseNullableFloat(req.query.destinationAuxiliaryLongitude) as number | null
                } as Coordinate,

                req.query.riderOriginAddress as string,
                req.query.riderDestinationAddress as string,
                req.query.riderAuxiliaryOriginAddress as string | null,
                req.query.riderAuxiliaryDestinationAddress as string | null,

                originNodeId,
                destinationNodeId,
                originAuxiliaryNodeId,
                destinationAuxiliaryNodeId,

                req.query.departureTime as string,
                // parseInt(req.query.departureFlexibility as string, 10) as number,
                60,
                req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string,
                req.query.requestType as string, req.query.searchDepth as string,
                resolvedOriginSearchBasis,
                resolvedDestinationSearchBasis,
                req.query.originAgencyNodeId as string,
                req.query.destinationAgencyNodeId as string
            ).then(data => {
                res.status(data.status).json(data.data);
            });
        });

        this.router.post("/driver/route/flex/generate", AuthMiddleware.ensureRoleIsPatron, buildGenerateFlexRouteDto, (req: Request, res: Response) => {
            const dto = (req as any).generateFlexDto;
            this.tripController.generateDriverFlexRoute(dto).then(data => {
                res.status(data.status).json(data.data);
            });
        });

        this.router.get("/driver/route/flex/exists", AuthMiddleware.ensureRoleIsPatron, (req: Request, res: Response) => {
            this.tripController.patronHasFlexTrips(req.headers.cookie as string | undefined).then(data => {
                res.status(data.status).json(data.data);
            });
        });

        this.router.post("/schedule", (req: Request, res: Response) => {
                try {
                    const originSearchBasis = req.body.originSearchBasis ?? req.body.tripOption?.originSearchBasis ?? null;
                    const destinationSearchBasis = req.body.destinationSearchBasis ?? req.body.tripOption?.destinationSearchBasis ?? null;
                    this.tripController.scheduleSelectedTrip(
                        req.body.tripOption, req.body.riderOriginAddress,
                        req.body.riderDestinationAddress,
                        parseInt(req.body.patronId, 10) as number, req.headers.cookie as string,
                        req.body.riderOriginNode ?? null,
                        req.body.riderDestinationNode ?? null,
                        originSearchBasis,
                        destinationSearchBasis
                    ).then(data => {
                        res.status(data.status).json(data.data);
                    });
                } catch (_error) {
                    res.status(500);
                }
            }
        );
    }
}

export default TripRouter;