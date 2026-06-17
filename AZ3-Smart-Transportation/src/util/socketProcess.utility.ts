import dotenv from "dotenv";
import {ChildProcess, fork} from "child_process";
import {ProcessListEntry, SessionDto} from "./interface.utility"
import {Server as SocketIOServer, Socket} from "socket.io";
import {SessionRepository} from "../database_configuration/repository/session.repository";
import KeyDB from "../database_configuration/redis.db";

dotenv.config({quiet: true});

interface CustomSocket extends Socket {
    sessionToken?: string;
    opType?: string;
}

class ProcessSocket {
    private static instance: ProcessSocket | null = null;
    private readonly processSocketList: { [email: string]: ProcessListEntry }
    private io: SocketIOServer;
    private sessionRepository: SessionRepository;

    private constructor(io: SocketIOServer) {
        this.processSocketList = {}
        this.io = io;
        this.sessionRepository = new SessionRepository();
        this.setupSocketListenerEmitter();

        this.io.use((socket: CustomSocket, next) => {
            const sessionToken: string | undefined = socket.handshake.headers.cookie?.split('; ').find((row: string) => row.startsWith('sessionToken='))?.split('=')[1];
            const opType: string | undefined = socket.handshake.query.typea as string;

            if (sessionToken) {
                socket.sessionToken = sessionToken; // Attach to socket object
                socket.opType = opType; // Attach custom data to socket object
                next();
            } else {
                next(new Error('Authentication error'));
            }
        });
    }

    static getInstance(io: SocketIOServer | null = null): ProcessSocket {
        if (!ProcessSocket.instance) {
            ProcessSocket.instance = new ProcessSocket(io!);
        }
        return ProcessSocket.instance;
    }

    public forkProcess(memoryRequiredGB: number = 2, processFilePath: string, opType: string,
                       userEmail: string = "", data: string = ""
                       // , timeZone: string | null = null, accountId: number | null = null,
                       // nodeOpType: string | null = null, sessionToken: string | null = null,
                       // fileName: string | null = null, scheduleFastestRoute: boolean = false
    ): void {
        try {
            const forkedProcess: ChildProcess = fork(processFilePath, [data
                    // timeZone ?? "", accountId?.toString() ?? "", nodeOpType ?? "",
                    // sessionToken ?? "", fileName ?? "",
                    // scheduleFastestRoute ? "true" : "false"
                ],
                {
                    execArgv: [
                        ...(process.env.IS_PROD === "false" ? ['-r', 'ts-node/register'] : []),
                        `--max-old-space-size=${memoryRequiredGB * 1024}`
                    ]
                });

            if (["511Process", "graphSyncProcess", "backupProcess", "restoreProcess"].includes(opType)) {
                if (opType in this.processSocketList) {
                    this.processSocketList[opType].childProcess = forkedProcess;
                    this.processSocketList[opType].status = "running"
                } else {
                    this.processSocketList[opType] = {
                        message: "",
                        childProcess: forkedProcess,
                        opType: opType,
                        status: "running",
                        sockets: []
                    };
                }
            } else {
                if (userEmail.trim().concat(opType) in this.processSocketList) {
                    this.processSocketList[userEmail.trim().concat(opType)].childProcess = forkedProcess;
                    this.processSocketList[userEmail.trim().concat(opType)].status = "running"
                } else {
                    this.processSocketList[userEmail.trim().concat(opType)] = {
                        message: "",
                        childProcess: forkedProcess,
                        opType: opType,
                        status: "running",
                        sockets: []
                    };
                }
            }

            forkedProcess.on("close", () => {
                const currentPid: number = forkedProcess.pid!;
                let keyToDelete: string | null = null;
                for (let key in this.processSocketList) {
                    if (this.processSocketList[key].childProcess && this.processSocketList[key].childProcess!.pid === currentPid) {
                        keyToDelete = key;
                        this.processSocketList[key].sockets.forEach((sckt) => {
                            sckt.emit(opType.concat("Status"), {"message": "completed"});
                        });
                    }
                }
                if (keyToDelete) {
                    delete this.processSocketList[keyToDelete];
                }
            });

            forkedProcess.on("message", (message: string) => {
                const currentPid: number = forkedProcess.pid!;
                if (message.split(":")[0] === "status") {
                    for (let key in this.processSocketList) {
                        if (this.processSocketList[key].childProcess && this.processSocketList[key].childProcess!.pid === currentPid) {
                            this.processSocketList[key].sockets.forEach((sckt: Socket) => {
                                sckt.emit(opType.concat("Status"), {"message": message.split(":")[1]});
                            });
                            this.processSocketList[key].message = message.split(":")[1];
                        }
                    }
                }
            });

            forkedProcess.on("error", (_error: Error) => {
            });
        } catch (error: any) {
            console.log(error);
        }
    }

    public async isProcessRunningForToken(opType: string, sessionToken: string | null = null): Promise<boolean> {
        let flag: boolean = false;
        if (sessionToken !== null) {
            try {
                const session: SessionDto | null = await this.sessionRepository.findSession({
                    where: {
                        sessionToken: sessionToken
                    },
                    include: [{
                        association: "user"
                    }]
                });
                if (session) {
                    for (let key in this.processSocketList) {
                        if (key === session!.user!.email.trim().concat(opType)) {
                            if (this.processSocketList[key].opType === opType && this.processSocketList[key].status !== "complete" && this.processSocketList[key].status !== "error" && this.processSocketList[key].status !== "") {
                                flag = true
                            }
                        }
                    }
                }
            } catch (error: any) {
            }
        } else {
            for (let key in this.processSocketList) {
                if (key.includes(opType)) {
                    if (this.processSocketList[key].opType === opType && this.processSocketList[key].status !== "complete" && this.processSocketList[key].status !== "error" && this.processSocketList[key].status !== "") {
                        flag = true
                    }
                }
            }
        }
        return flag;
    }

    private setupSocketListenerEmitter(): void {
        this.io.on("connect", (socket: CustomSocket) => {

            // When user visits the Trips page, store "fetchRealTimes" in KeyDB
            socket.on("tripsPageLoaded", async () => {
                const now = Math.floor(Date.now() / 1000) + 60
                await KeyDB.set("fetchRealTimes", "active", now);
                // console.log("User visited Trips Page: 'fetchRealTimes' key set");
            });

            // socket.on("tripRealTimeUpdate", (data) => this.handleTripRealTimeUpdate(socket, data));
            socket.on("tripRealTimeUpdate", async (data) => {
                try {
                    const {agency, routeId, tripId} = JSON.parse(data);

                    if (!agency || !routeId || !tripId) {
                        socket.emit(
                            "updatedTrip",
                            JSON.stringify({error: "Invalid request. Required: agency, routeId, tripId."})
                        );
                        return;
                    }

                    const tripKey = `${agency}:${routeId}:${tripId}`;
                    let tripData = await KeyDB.get(tripKey);

                    // If tripData is missing and "fetchRealTimes" key is not present, wait and try again.
                    if (!tripData || !(await KeyDB.get("fetchRealTimes"))) {
                        await new Promise((resolve) => setTimeout(resolve, 5000));
                        tripData = await KeyDB.get(tripKey);
                        if (!tripData) {

                            socket.emit("updatedTrip", JSON.stringify({
                                message: "No updated trip data was found",
                                updatedData: tripData
                            }),);
                            return;
                        }
                    }
                    // Emit the trip data.
                    socket.emit("updatedTrip", JSON.stringify({
                        message: "Trip data updated successfully",
                        updatedData: tripData
                    }));
                    //socket.emit("updatedTrip", tripData);
                    return;
                } catch (error) {
                    // console.error("Error processing tripRealTimeUpdate:", error);
                    socket.emit("updatedTrip", JSON.stringify({error: "Server error"}));
                }
            });

            // socket.on("sessionToken511", async () => {
            //     const session: SessionDto | null = await this.sessionRepository.findSession({
            //         where: {
            //             sessionToken: socket.sessionToken
            //         },
            //         include: [{
            //             association: "user"
            //         }]
            //     });
            //     if (session) {
            //         if (session!.user!.email.trim().concat("511") in this.processSocketList) {
            //             this.processSocketList[session!.user!.email!.trim().concat("511")].sockets.push(socket);
            //         } else {
            //             this.processSocketList[session!.user!.email!.trim().concat("511")] = {
            //                 message: "",
            //                 childProcess: null,
            //                 opType: "511",
            //                 status: "",
            //                 sockets: [socket]
            //             };
            //         }
            //     }
            // });
            socket.on("backupProcess", async () => {
                if ("backupProcess" in this.processSocketList) {
                    this.processSocketList["backupProcess"].sockets.push(socket);
                } else {
                    this.processSocketList["backupProcess"] = {
                        message: "",
                        childProcess: null,
                        opType: "backupProcess",
                        status: "",
                        sockets: [socket]
                    };
                }
            });
            socket.on("backupProcessStatus", async () => {
                if ("backupProcess" in this.processSocketList) {
                    let currentMessage: string = this.processSocketList["backupProcess"].message;
                    socket.emit("backupProcessStatus", {"message": currentMessage})
                }
            });

            socket.on("restoreProcess", async () => {
                if ("restoreProcess" in this.processSocketList) {
                    this.processSocketList["restoreProcess"].sockets.push(socket);
                } else {
                    this.processSocketList["restoreProcess"] = {
                        message: "",
                        childProcess: null,
                        opType: "restoreProcess",
                        status: "",
                        sockets: [socket]
                    };
                }
            });
            socket.on("restoreProcessStatus", async () => {
                if ("restoreProcess" in this.processSocketList) {
                    let currentMessage: string = this.processSocketList["restoreProcess"].message;
                    socket.emit("restoreProcessStatus", {"message": currentMessage})
                }
            });

            socket.on("511Process", async () => {
                if ("511Process" in this.processSocketList) {
                    this.processSocketList["511Process"].sockets.push(socket);
                } else {
                    this.processSocketList["511Process"] = {
                        message: "",
                        childProcess: null,
                        opType: "511Process",
                        status: "",
                        sockets: [socket]
                    };
                }
            });
            socket.on("511ProcessStatus", async () => {
                if ("511Process" in this.processSocketList) {
                    let currentMessage: string = this.processSocketList["511Process"].message;
                    socket.emit("511ProcessStatus", {"message": currentMessage})
                }
            });

            socket.on("graphSyncProcess", async () => {
                if ("graphSyncProcess" in this.processSocketList) {
                    this.processSocketList["graphSyncProcess"].sockets.push(socket);
                } else {
                    this.processSocketList["graphSyncProcess"] = {
                        message: "",
                        childProcess: null,
                        opType: "graphSyncProcess",
                        status: "",
                        sockets: [socket]
                    };
                }
            });
            socket.on("graphSyncProcessStatus", async () => {
                if ("graphSyncProcess" in this.processSocketList) {
                    let currentMessage: string = this.processSocketList["graphSyncProcess"].message;
                    socket.emit("graphSyncProcessStatus", {"message": currentMessage})
                }
            });

            // socket.on("511Clear", async () => {
            //     if ("511Clear" in this.processSocketList) {
            //         this.processSocketList["511Clear"].sockets.push(socket);
            //     } else {
            //         this.processSocketList["511Clear"] = {
            //             message: "",
            //             childProcess: null,
            //             opType: "511Clear",
            //             status: "",
            //             sockets: [socket]
            //         };
            //     }
            // });
            // socket.on("poolStatus511Clear", async () => {
            //     if ("511Clear" in this.processSocketList) {
            //         let currentMessage: string = this.processSocketList["511Clear"].message;
            //         socket.emit("uploadStatus511Clear", {"message": currentMessage})
            //     }
            // });
            // socket.on("sessionTokenNode", async () => {
            //     const session: SessionDto | null = await this.sessionRepository.findSession({
            //         where: {
            //             sessionToken: socket.sessionToken
            //         },
            //         include: [{
            //             association: "user"
            //         }]
            //     });
            //     if (session) {
            //         if (session!.user!.email.trim().concat("Node") in this.processSocketList) {
            //             this.processSocketList[session!.user!.email!.trim().concat("Node")].sockets.push(socket);
            //         } else {
            //             this.processSocketList[session!.user!.email!.trim().concat("Node")] = {
            //                 message: "",
            //                 childProcess: null,
            //                 opType: "Node",
            //                 status: "",
            //                 sockets: [socket]
            //             };
            //         }
            //     }
            // });
            // socket.on("poolStatusNode", async () => {
            //     const session: SessionDto | null = await this.sessionRepository.findSession({
            //         where: {
            //             sessionToken: socket.sessionToken
            //         },
            //         include: [{
            //             association: "user"
            //         }]
            //     });
            //     if (session) {
            //         if (session!.user!.email.trim().concat("Node") in this.processSocketList) {
            //             let currentMessage: string = this.processSocketList[session!.user!.email!.trim().concat("Node")].message;
            //             socket.emit("uploadStatusNode", {"message": currentMessage})
            //         }
            //     }
            // });
            // socket.on("sessionTokenRouteBatch", async () => {
            //     const session: SessionDto | null = await this.sessionRepository.findSession({
            //         where: {
            //             sessionToken: socket.sessionToken
            //         },
            //         include: [{
            //             association: "user"
            //         }]
            //     });
            //     if (session) {
            //         if (session!.user!.email.trim().concat("RouteBatch") in this.processSocketList) {
            //             this.processSocketList[session!.user!.email!.trim().concat("RouteBatch")].sockets.push(socket);
            //         } else {
            //             this.processSocketList[session!.user!.email!.trim().concat("RouteBatch")] = {
            //                 message: "",
            //                 childProcess: null,
            //                 opType: "RouteBatch",
            //                 status: "",
            //                 sockets: [socket]
            //             };
            //         }
            //     }
            // });
            // socket.on("poolStatusRouteBatch", async () => {
            //     const session: SessionDto | null = await this.sessionRepository.findSession({
            //         where: {
            //             sessionToken: socket.sessionToken
            //         },
            //         include: [{
            //             association: "user"
            //         }]
            //     });
            //     if (session) {
            //         if (session!.user!.email.trim().concat("RouteBatch") in this.processSocketList) {
            //             let currentMessage: string = this.processSocketList[session!.user!.email!.trim().concat("RouteBatch")].message;
            //             socket.emit("uploadStatusRouteBatch", {"message": currentMessage})
            //         }
            //     }
            // });
            // socket.on("sessionTokenBatchSearch", async () => {
            //     const session: SessionDto | null = await this.sessionRepository.findSession({
            //         where: {
            //             sessionToken: socket.sessionToken
            //         },
            //         include: [{
            //             association: "user"
            //         }]
            //     });
            //     if (session) {
            //         if (session!.user!.email.trim().concat("BatchSearch") in this.processSocketList) {
            //             this.processSocketList[session!.user!.email!.trim().concat("BatchSearch")].sockets.push(socket);
            //         } else {
            //             this.processSocketList[session!.user!.email!.trim().concat("BatchSearch")] = {
            //                 message: "",
            //                 childProcess: null,
            //                 opType: "BatchSearch",
            //                 status: "",
            //                 sockets: [socket]
            //             };
            //         }
            //     }
            // });
            // socket.on("poolStatusBatchSearch", async () => {
            //     const session: SessionDto | null = await this.sessionRepository.findSession({
            //         where: {
            //             sessionToken: socket.sessionToken
            //         },
            //         include: [{
            //             association: "user"
            //         }]
            //     });
            //     if (session) {
            //         if (session!.user!.email.trim().concat("BatchSearch") in this.processSocketList) {
            //             let currentMessage: string = this.processSocketList[session!.user!.email!.trim().concat("BatchSearch")].message;
            //             socket.emit("uploadStatusBatchSearch", {"message": currentMessage})
            //         }
            //     }
            // });
            socket.on("disconnect", () => {
                for (let key in this.processSocketList) {
                    this.processSocketList[key].sockets = this.processSocketList[key].sockets.filter(sckt => sckt.id !== socket.id);
                }
            });
        });
    }
}

export default ProcessSocket;