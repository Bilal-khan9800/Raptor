import dotenv from "dotenv";
import express, {Application, Request, Response} from "express";
import cors from "cors";
import path from "path";
import compression from "compression";
import cookieParser from "cookie-parser";
import {createServer, Server} from "http";
import {Server as SocketIOServer} from "socket.io";
import UserRouter from "./route/user.route";
import SessionRouter from "./route/session.route";
import DBSummaryRouter from "./route/dbsummary.route";
import GTFSRouter from "./route/GTFS.route";
import ProcessSocket from "./util/socketProcess.utility";
import {AuthMiddleware} from "./middleware/auth.middleware";
import {existsSync, mkdirSync} from "fs";
import PatronAccountRouter from "./route/patron.route";
import RouteRouter from "./route/route.route";
import MapRouter from "./route/map.route";
import AgencyAccountRouter from "./route/agencyAccount.route";
import NodeRouter from "./route/node.route";
import TripRouter from "./route/trip.route";
import TripNodeRouter from "./route/tripNode.route";
import ShapePointRouter from "./route/shapePoint.route";
import CalendarServiceRouter from "./route/calendarService.route";
import FareRouter from "./route/fare.route";
import NodeTemplateRouter from "./route/nodeTemplate.route";
import PatronVehicleRouter from "./route/patronVehicle.route";
import {ChildProcess, fork} from "child_process";
import {getAgencyNames, getGlobalConfigValueSync, setGlobalConfigValueSync} from "./util/helper.utility";
import cron from "node-cron";
import KeyDB from "./database_configuration/redis.db";
import UserInvitationRouter from "./route/userInvitation.route";
import {UserInvitationRepository} from "./database_configuration/repository/userInvitation.repository";
import TripActivityRouter from "./route/tripActivity.route";
import SavedAddressRouter from "./route/savedAddress.route";
import PaymentInformationRouter from "./route/paymentInformation.route";
import DBControlManualRouter from "./route/dbControlManual.route";
import DocumentationRouter from "./route/documentation.route";
import {SessionService} from "./service/session.service";


dotenv.config({quiet: true});

class App {
    private readonly express: Application;
    private readonly server: Server;
    private readonly io: SocketIOServer;

    private userRouter: UserRouter;
    private sessionRouter: SessionRouter;

    private agencyAccountRouter: AgencyAccountRouter;

    private dbSummaryRouter: DBSummaryRouter;
    private gtfsRouter: GTFSRouter;
    private dbControlManualRouter: DBControlManualRouter;

    private routeRouter: RouteRouter;
    private tripRouter: TripRouter
    private tripNodeRouter: TripNodeRouter
    private shapePointRouter: ShapePointRouter
    private calendarServiceRouter: CalendarServiceRouter
    private patronVehicleRouter: PatronVehicleRouter;

    private nodeRouter: NodeRouter;
    private patronAccountRouter: PatronAccountRouter;

    private mapRouter: MapRouter;
    private fareRouter: FareRouter;
    private nodeTemplateRouter: NodeTemplateRouter;
    private userInvitationRouter: UserInvitationRouter;

    private tripActivityRouter: TripActivityRouter;
    private savedAddressRouter: SavedAddressRouter;
    private paymentInformationRouter: PaymentInformationRouter;
    private documentationRouter: DocumentationRouter;

    constructor() {
        this.express = express();
        this.server = createServer(this.express);

        const clientPort = process.env.CLIENT_PORT || "3001";
        const socketAllowedOrigins = process.env.IS_PROD === "true"
            ? ["https://admin.az3tech.com"]
            : [
                `http://localhost:${clientPort}`
            ];

        this.io = new SocketIOServer(this.server, {
            cors: {
                origin: socketAllowedOrigins,
                methods: ['GET', 'POST'],
                credentials: true,
                allowedHeaders: ['Content-Type', 'Authorization', 'Cookie']
            }
        });

        ProcessSocket.getInstance(this.io);
        this.userRouter = new UserRouter();
        this.sessionRouter = new SessionRouter();

        this.agencyAccountRouter = new AgencyAccountRouter();
        this.dbSummaryRouter = new DBSummaryRouter();
        this.gtfsRouter = new GTFSRouter();
        this.dbControlManualRouter = new DBControlManualRouter();

        this.patronAccountRouter = new PatronAccountRouter();
        this.patronVehicleRouter = new PatronVehicleRouter();

        this.routeRouter = new RouteRouter();
        this.fareRouter = new FareRouter();
        this.tripRouter = new TripRouter();
        this.tripNodeRouter = new TripNodeRouter();
        this.shapePointRouter = new ShapePointRouter();
        this.calendarServiceRouter = new CalendarServiceRouter()

        this.nodeRouter = new NodeRouter();
        this.nodeTemplateRouter = new NodeTemplateRouter();

        this.userInvitationRouter = new UserInvitationRouter();

        this.tripActivityRouter = new TripActivityRouter();
        this.savedAddressRouter = new SavedAddressRouter();
        this.paymentInformationRouter = new PaymentInformationRouter();
        this.documentationRouter = new DocumentationRouter();
        this.mapRouter = new MapRouter();

        this.setupMiddleWare();
        this.setupRoutes();
        this.createDirectoryIfNotExists();

        // Process to read realtime data from 511 (GTFS)
        let utilProcessFile = process.env.IS_PROD === 'true' ? "cacheGtfsRealtime.process.js" : "cacheGtfsRealtime.process.ts";
        fork(path.join(__dirname, "util", "process", utilProcessFile), {
            execArgv: [
                ...(process.env.IS_PROD === "false" ? ['-r', 'ts-node/register'] : []),
                `--max-old-space-size=${2 * 1024}`
            ]
        });

        if (process.env.IS_PROD === "true") {
            this.express.set('trust proxy', 1);
        }

        // Schedule a recurring job to run every day at midnight
        cron.schedule('00 00 * * *', async () => {
                try {
                    let utilProcessFile = process.env.IS_PROD === 'true' ? "systemNodeOutOfService.process.js" : "systemNodeOutOfService.process.ts";
                    ProcessSocket.getInstance().forkProcess(1,
                        path.join(__dirname, "util", "process", utilProcessFile),
                        "systemNodeServiceStatusProcess", "", ""
                    );
                } catch (error) {
                    console.error('Error in scheduled task:', error);
                }

                try {
                    setGlobalConfigValueSync("dBSync", false);
                } catch (error: any) {
                    console.error("[writeDBSyncFlag] :x: Error writing DBSync flag:", error.message);
                }
            },
            {
                timezone: 'America/Los_Angeles'
            });

        cron.schedule('00 * * * *', async () => {
            try {
                let utilProcessFile = process.env.IS_PROD === 'true' ? "inviteUser.process.js" : "inviteUser.process.ts";
                ProcessSocket.getInstance().forkProcess(1,
                    path.join(__dirname, "util", "process", utilProcessFile),
                    "userInviteProcess", "", ""
                );
            } catch (error) {
                console.error('Error in scheduled task:', error);
            }
        }, {
            timezone: 'America/Los_Angeles'
        });

        // Schedule a recurring job to run every day at 0100 hours
        cron.schedule('00 01 * * *', async () => {
            try {
                if ((await KeyDB.get("freezeSyncOperations")) !== "true") {
                    if (getGlobalConfigValueSync<boolean>("dBSync", false)) {
                        return;
                    }
                    if (!(await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) && !(await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess"))) {
                        let utilProcessFile = process.env.IS_PROD === 'true' ? "dbGtfsSync.process.js" : "dbGtfsSync.process.ts";
                        ProcessSocket.getInstance().forkProcess(10,
                            path.join(__dirname, "util", "process", utilProcessFile),
                            "511Process", "",
                            JSON.stringify(
                                {
                                    agenciesList: await getAgencyNames(true),
                                    isGTFS: true
                                }
                            )
                        );

                        do {
                            await new Promise(resolve => setTimeout(resolve, 10000));
                        } while ((await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) || (await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")))
                        await new Promise(resolve => setTimeout(resolve, 2000));

                        do {
                            await new Promise(resolve => setTimeout(resolve, 5000));
                        } while ((await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) || (await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")) || (await ProcessSocket.getInstance().isProcessRunningForToken("nodeTemplateProcess")))
                        await new Promise(resolve => setTimeout(resolve, 2000));

                        if (!(await ProcessSocket.getInstance().isProcessRunningForToken("511Process")) && !(await ProcessSocket.getInstance().isProcessRunningForToken("graphSyncProcess")) && !(await ProcessSocket.getInstance().isProcessRunningForToken("nodeTemplateProcess"))) {
                            const utilProcessFile = process.env.IS_PROD === 'true' ? "graphSync.process.js" : "graphSync.process.ts";
                            ProcessSocket.getInstance().forkProcess(4,
                                path.join(__dirname, "util", "process", utilProcessFile),
                                "graphSyncProcess", "", '{"tripId": null}'
                            );
                        }
                        try {
                            setGlobalConfigValueSync("dBSync", true);
                        } catch (error: any) {
                            console.error("[writeDBSyncFlag] :x: Error writing DBSync flag:", error.message);
                        }
                    }
                }
            } catch (error) {
                console.error('Error in scheduled task:', error);
            }
        }, {
            timezone: 'America/Los_Angeles'
        });

        this.startNotificationWorker();
    }

    public exposeExpress(): Application {
        return this.express;
    }

    public start(): void {
        const port: number = parseInt(process.env.SERVER_PORT as string, 10);
        this.express.set("port", port);
        this.server.listen(port, () => {
            if (process.env.IS_PROD === "false") {
                const addr = this.server.address();
                const bind = typeof addr === "string" ? `pipe ${addr}` : `port ${addr?.port}`;
                console.log(`Listening on ${bind}`);
            }
        });
    }

    public stop(): void {
        this.stopServer();
    }

    private startNotificationWorker() {
        let utilProcessFile = process.env.IS_PROD === 'true' ? "notificationWorker.process.js" : "notificationWorker.process.ts";
        const workerPath = path.resolve(__dirname, 'util', 'process', utilProcessFile); // compiled JS path if using TS
        let worker: ChildProcess = fork(workerPath, [],
            {
                execArgv: [
                    ...(process.env.IS_PROD === "false" ? ['-r', 'ts-node/register'] : []),
                    `--max-old-space-size=${1024}`
                ]
            }
        );

        // console.log('[Main] Worker started with PID', worker.pid);

        // Restart on exit
        worker.on('exit', (code, signal) => {
            console.error(`[Main] Worker exited (code: ${code}, signal: ${signal}). Restarting...`);
            setTimeout(this.startNotificationWorker, 5000); // wait 1s before restart
        });

        worker.on('error', (err) => {
            console.error('[Main] Worker error:', err);
        });
    }

    private setupMiddleWare(): void {
        const clientPort = process.env.CLIENT_PORT || "3001";
        const allowedOrigins = process.env.IS_PROD === 'true'
            ? ['https://admin.az3tech.com']
            : [
                `http://localhost:${clientPort}`
            ];

        const corsOptions = {
            origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
                if (!origin || allowedOrigins.includes(origin)) {
                    callback(null, true);
                } else {
                    callback(new Error('Not allowed by CORS'));
                }
            },
            credentials: true,
            methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
            allowedHeaders: ['Content-Type', 'Authorization', 'Cookie']
        };

        this.express.use(cors(corsOptions));
        this.express.use(compression());
        this.express.use(cookieParser());
        this.express.use(express.json({limit: "50mb"}));
        this.express.use(express.urlencoded({limit: "50mb", extended: true}));
        if (process.env.IS_PROD === "true") {
            this.express.use(express.static(path.resolve(__dirname, "../", "public"), {
                setHeaders: (res, path) => {
                    if (path.endsWith('.js')) {
                        res.setHeader('Content-Type', 'application/javascript');
                    }
                    if (path.endsWith('.css')) {
                        res.setHeader('Content-Type', 'text/css');
                    }
                }
            }));
        }
    }

    private setupRoutes(): void {
        this.express.use("/api/user", this.userRouter.getUserRouter());

        this.express.use("/api/session", this.sessionRouter.getSessionRouter());

        this.express.use("/api/summary", this.dbSummaryRouter.getDBSummaryRouter());

        this.express.use("/api/dbControlManual", AuthMiddleware.ensureAuthenticated, AuthMiddleware.ensureAnyAdmin, this.dbControlManualRouter.getDBControlManualRouter());

        this.express.use("/api/gtfs", AuthMiddleware.ensureAuthenticated, this.gtfsRouter.getGTFSRouter());

        this.express.use("/api/patron", this.patronAccountRouter.getPatronAccountRouter());

        this.express.use("/api/patronVehicle", this.patronVehicleRouter.getPatronVehicleRouter());

        this.express.use("/api/route", this.routeRouter.getRouteRouter());

        this.express.use("/api/trip", AuthMiddleware.ensureAuthenticated, this.tripRouter.getTripRouter());

        this.express.use("/api/fare", AuthMiddleware.ensureAuthenticated, this.fareRouter.getFareRouter());

        this.express.use("/api/shapepoints", AuthMiddleware.ensureAuthenticated, this.shapePointRouter.getShapePointRouter());

        this.express.use("/api/calendarservice", AuthMiddleware.ensureAuthenticated, this.calendarServiceRouter.getCalendarServiceRouter());

        this.express.use("/api/tripnode", AuthMiddleware.ensureAuthenticated, this.tripNodeRouter.getTripNodeRouter());

        this.express.use("/api/node", AuthMiddleware.ensureAuthenticated, this.nodeRouter.getNodeRouter());

        this.express.use("/api/map", AuthMiddleware.ensureAuthenticated, this.mapRouter.getMapRouter());

        this.express.use("/api/agency", this.agencyAccountRouter.getAgencyAccountRouter());

        this.express.use("/api/nodeTemplate", AuthMiddleware.ensureAuthenticated, this.nodeTemplateRouter.getNodeTemplateRouter());

        this.express.use("/api/userInvitation", AuthMiddleware.ensureAuthenticated, this.userInvitationRouter.getUserInvitationRouter());

        this.express.use("/api/tripActivity", AuthMiddleware.ensureAuthenticated, this.tripActivityRouter.getTripActivityRouter());

        this.express.use("/api/savedAddress", AuthMiddleware.ensureAuthenticated, this.savedAddressRouter.getSavedAddressRouter());

        this.express.use("/api/paymentInformation", this.paymentInformationRouter.getPaymentInformationRouter());

        this.express.use("/api/documentation", AuthMiddleware.ensureAuthenticated, this.documentationRouter.getDocumentationRouter());

        this.express.get("/api/version", AuthMiddleware.ensureAuthenticated, async (_req: Request, res: Response) => {
            try {
                const appVersion = process.env.VERSION_NUMBER;
                res.status(200).json({"versionNumber": appVersion});
            } catch (error) {
                res.status(500);
            }
        });


        //New APN token update endpoint

        this.express.post("/api/patron/apnToken/update", async (_req: Request, res: Response) => {

            const apnToken = _req.headers["apntoken"] || _req.headers["devicetoken"] || _req.body?.apnToken;

            // Get session token from cookie header
            const sessionToken =
                (_req.cookies?.sessionToken ||
                    (_req.headers.cookie?.split("sessionToken=")[1] ?? null)) || ((_req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string);

            // Display only APN token and session token
            // console.log("APN Token Update Request:", {
            //     apnToken,
            //     sessionToken
            // });

            if (sessionToken && apnToken) {
                try {
                    await new SessionService().updateApnTokenBySessionToken(sessionToken, apnToken as string);
                } catch (error) {
                    console.error("Error updating APN token:", error);
                }
            }

            res.sendStatus(200); // just acknowledge


        });

        this.express.post('/sms-status-callback', async (req: Request, res: Response): Promise<void> => {
            const {MessageSid: messageSid, MessageStatus: messageStatus, ErrorCode: errorCode} = req.body;

            if (messageStatus === 'delivered' || errorCode) {
                await new UserInvitationRepository().updateUserInvitation(
                    {status: errorCode ? 'SENT_FAILED' : 'SENT_DELIVERED'},
                    {smsSid: messageSid}
                );
            }

            res.status(200).json({success: true});
        });

        if (process.env.IS_PROD === "true") {
            this.express.get(/.*/, (_req: Request, res: Response) => {
                res.sendFile(path.resolve(__dirname, "../", "public", "index.html"));
            });
        }
    }

    private stopServer(): void {
        if (this.server) {
            this.server.close(() => {
            });
        }
    }

    private createDirectoryIfNotExists(): void {
        if (!existsSync(path.resolve(__dirname, "util", "tempFiles"))) {
            mkdirSync(path.resolve(__dirname, "util", "tempFiles"), {recursive: true});
        }
        if (!existsSync(path.resolve(__dirname, "util", "logs"))) {
            mkdirSync(path.resolve(__dirname, "util", "logs"), {recursive: true});
        }
        if (!existsSync(path.resolve(__dirname, "util", "logs", "gtfsSyncLogs"))) {
            mkdirSync(path.resolve(__dirname, "util", "logs", "gtfsSyncLogs"), {recursive: true});
        }
        if (!existsSync(path.resolve(__dirname, "util", "logs", "tripSearchAlgorithmLogs"))) {
            mkdirSync(path.resolve(__dirname, "util", "logs", "tripSearchAlgorithmLogs"), {recursive: true});
        }
        if (!existsSync(path.resolve(__dirname, "util", "logs", "backupLogs"))) {
            mkdirSync(path.resolve(__dirname, "util", "logs", "backupLogs"), {recursive: true});
        }
        if (!existsSync(path.resolve(__dirname, "util", "tempFiles", "uploads"))) {
            mkdirSync(path.resolve(__dirname, "util", "tempFiles", "uploads"), {recursive: true});
        }
        if (!existsSync(path.resolve(__dirname, "util", "logs", "dbControlManuals"))) {
            mkdirSync(path.resolve(__dirname, "util", "logs", "dbControlManuals"), {recursive: true});
        }
    }
}

export default App;