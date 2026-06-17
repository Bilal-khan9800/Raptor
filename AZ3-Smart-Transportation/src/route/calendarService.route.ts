// import multer, {Multer} from "multer";
import {Request, Response, Router} from "express";
import {CalendarServiceController} from "../controller/calendarService.controller";

// import { RouteOption } from "../util/interface.utility";

class CalendarServiceRouter {

    private readonly router: Router;
    private calendarServiceController: CalendarServiceController;

    // private upload: Multer;

    constructor() {
        // this.upload = multer({storage: multer.memoryStorage()});

        this.calendarServiceController = new CalendarServiceController();
        this.router = Router();
        this.initializeRoutes();
    }

    public getCalendarServiceRouter(): Router {
        return this.router;
    }

    private initializeRoutes() {
        this.router.get("/", (_req: Request, res: Response) => {
            this.calendarServiceController.listCalendarServiceDates(_req.query.serviceId as number | undefined).then(data => res.status(data.status).json(data.data));
        });

        // this.router.post("/filter/purge/:id", (req: Request, res: Response) => {
        //     this.calendarServiceController.deleteRoutesByFilters(req.body as FilterForm, parseInt(req.params.id as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/list/:id", (req: Request, res: Response) => {
        //     this.calendarServiceController.listRoutesByDriverId(parseInt(req.params.id as string, 10) as number, parseInt(req.query.pageNumber as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.delete("/tags", (req: Request, res: Response) => {
        //     this.calendarServiceController.deleteRouteByTags(req.query.tagListStr as string | undefined).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.delete("/:drouteId", (req: Request, res: Response) => {
        //     this.calendarServiceController.deleteRouteById(parseInt(req.params.drouteId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/tags", (_req: Request, res: Response) => {
        //     this.calendarServiceController.getRouteDistinctTagList().then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/test", (req: Request, res: Response) => {
        //     this.calendarServiceController.test().then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/pagecount", (_req: Request, res: Response) => {
        //     this.calendarServiceController.getTripPageCount().then(data => res.status(data.status).json(data.data));
        // });

        // this.router.post("/import/batch", this.upload.single("file"), (req: Request, res: Response) => {
        //     this.calendarServiceController.batchImportRoutes(req.file as Express.Multer.File, parseInt(req.body.accountId as string) as number | undefined, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string, req.body.isCsvResourceId as string).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.post("/import/transit", AuthMiddleware.ensureCommercialTransitSuperAdmin, this.upload.single("file"), (req: Request, res: Response) => {
        //     this.calendarServiceController.transitImportRoutes(req.file as Express.Multer.File, req.body.scheduledWeekdays as string | undefined, req.body.scheduledStartDate as string | undefined, req.body.scheduledEndDate as string | undefined, parseInt(req.body.accountId as string) as number | undefined, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/log", (req: Request, res: Response) => {
        //     this.calendarServiceController.listLogFileNames(req.query.fileGroupName as string, req.query.fileMimeType as string).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.delete("/log/delete", (req: Request, res: Response) => {
        //     this.calendarServiceController.deleteLogByName(req.query.fileName as string | undefined).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/log/download", (req: Request, res: Response) => {
        //     this.calendarServiceController.downloadLogFiles(req.query.fileName as string | undefined, req.query.fileGroupName as string, req.query.fileMimeType as string).then((data) => {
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

        // this.router.get("/node/betweentime", (req: Request, res: Response) => {
        //     this.calendarServiceController.displayRoutesAtNodeBetweenTimeFrame(
        //         parseInt(req.query.nodeId as string, 10) as number,
        //         req.query.departureDateTimeWindow as string,
        //         parseInt(req.query.departureFlexibility as string, 10),
        //         parseInt(req.query.isPartial as string, 10),
        //         parseInt(req.query.timeLimit as string, 10),
        //         req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string
        //     ).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/match/strategy", (req: Request, res: Response) => {
        //     this.calendarServiceController.findMatchingRoutes(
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
        //     this.calendarServiceController.calculateCapacityAnalytics(
        //         req.query.startDateTimeRange as string,
        //         req.query.endDateTimeRange as string
        //     ).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.get("/node/riders/routes", (req: Request, res: Response) => {
        //     this.calendarServiceController.getRidersScheduledOnNode(parseInt(req.query.nodeId as string, 10) as number).then(data => res.status(data.status).json(data.data));
        // });

        // this.router.post("/requested/detail", (req: Request, res: Response) => {
        //     this.calendarServiceController.requestedRouteOptionDetail(req.body as RouteOption, req.headers.cookie?.split("=").at(-1)?.trim() ?? "" as string,).then(data => res.status(data.status).json(data.data));
        // });
    }
}

export default CalendarServiceRouter;