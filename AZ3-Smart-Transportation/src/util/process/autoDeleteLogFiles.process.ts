import {promises as fsPromises} from "fs";
import {DateTime} from "luxon";
import path from "path";

function autoDeleteLogFilesAfter24Hours() {
    const logsDir = path.resolve(__dirname, "../", "logs");

    fsPromises.readdir(logsDir).then((files: string[]) => {
        files.forEach((file: string) => {
            if (
                path.extname(file) === ".log" &&
                path.basename(file).includes("new_request")
            ) {
                const timestamp = file.split("_")[2]?.replace(".log", "");

                const fileTime = DateTime.fromFormat(timestamp, "yyyyMMddHHmmss", {zone: "utc"});

                const fileExpiry = fileTime.plus({hours: 24});

                if (DateTime.utc() > fileExpiry) {
                    fsPromises.unlink(path.join(logsDir, file)).then(() => {
                        // File deleted
                    });
                }
            }
        });
    });
}

autoDeleteLogFilesAfter24Hours();
