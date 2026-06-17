import {Socket} from "socket.io";
import {ChildProcess} from "child_process";

export interface ProcessListEntry {
    message: string;
    childProcess: ChildProcess | null;
    opType: string;
    status: string;
    sockets: Array<Socket>;
}
