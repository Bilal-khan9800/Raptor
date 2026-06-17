import {NextFunction, Request, Response} from "express";
import {CustomError, FlexRouteRequestBody} from "../util/interface.utility";
import {DateTime} from "luxon";

export function buildGenerateFlexRouteDto(req: Request, res: Response, next: NextFunction): void {
    const {
        originLatitude,
        originLongitude,
        destinationLatitude,
        destinationLongitude,
        driverOriginAddress,
        driverDestinationAddress,
        endDepartureTime,
        startDepartureTime,
        startDate
        // expectedDepartureTime,
        // startDate,
        // endDate,
        // selectedDays,
    } = req.body || {};

    // Validate selectedDays is an array (7 booleans) and convert to '1'/'0' string
    // const selectedDaysArray: Array<boolean> = Array.isArray(selectedDays) ? selectedDays : [];
    // if (selectedDaysArray.length !== 7) {
    //     res.status(422).json({message: "Invalid data"});
    //     return;
    // }
    // const selectedDaysPattern = selectedDaysArray.map((d) => (d ? "1" : "0")).join("");

    const dto: FlexRouteRequestBody = {
        origin: {
            latitude: parseFloat(originLatitude as string),
            longitude: parseFloat(originLongitude as string)
        },
        destination: {
            latitude: parseFloat(destinationLatitude as string),
            longitude: parseFloat(destinationLongitude as string)
        },
        originAddress: driverOriginAddress as string,
        destinationAddress: driverDestinationAddress as string,
        startDepartureTime: startDepartureTime as string,
        endDepartureTime: endDepartureTime as string,
        // expectedDepartureTime: expectedDepartureTime as string,
        sessionToken: req.headers.cookie?.split("=").at(-1)?.trim(),
        tripDate: startDate as string,
        flexibility: NaN
        // startDate: startDate as string,
        // endDate: endDate as string,
        // selectedDaysPattern,
    };

    // Basic validation here to short-circuit early and keep controller slim
    try {
        if (
            Number.isNaN(dto.origin.latitude) ||
            Number.isNaN(dto.origin.longitude) ||
            Number.isNaN(dto.destination.latitude) ||
            Number.isNaN(dto.destination.longitude)
        ) {
            throw new CustomError("Invalid coordinates", 400);
        }

        if (
            !dto.tripDate ||
            !dto.originAddress ||
            !dto.destinationAddress ||
            !dto.startDepartureTime ||
            !dto.endDepartureTime
        ) {
            throw new CustomError("Missing required fields", 400);
        }

        const la = "America/Los_Angeles";
        // const todayLa = DateTime.now().setZone(la).startOf("day");
        const start = DateTime.fromISO(`${dto.tripDate}T${dto.startDepartureTime}`, {zone: la})
        // .startOf("day");
        const end = DateTime.fromISO(`${dto.tripDate}T${dto.endDepartureTime}`, {zone: la})
        // .startOf("day");

        const todayLA = DateTime.now()
            .setZone(la)
            .startOf("day");

        const tripDay = start.startOf("day");

        const minutesSinceMidnight = (dt: DateTime) =>
            dt.hour * 60 + dt.minute;

        const isInBlockedWindow = (dt: DateTime) => {
            const minutes = minutesSinceMidnight(dt);
            return minutes >= 22 * 60 || minutes < 2 * 60;
        };

        if (
            tripDay < todayLA ||
            tripDay > todayLA.plus({days: 2})
        ) {
            throw new CustomError(
                "Trip date must be today or within the next two days",
                422
            );
        }

        if (!start.isValid || !end.isValid) {
            throw new CustomError("Invalid date or time format", 400);
        }
        if (end < start) {
            throw new CustomError("End time must be after start time", 422);
        }

        if (end.diff(start).minutes > 60) {
            throw new CustomError("Trip duration cannot exceed 60 minutes", 422);
        }

        // if (DateTime.now().setZone("America/Los_Angeles") > start) {
        //     throw new CustomError("Start time must be in the future", 422);
        // }

        if (isInBlockedWindow(start) || isInBlockedWindow(end)) {
            throw new CustomError("Start/end time cannot be between 22:00 and 02:00", 422);
        }

        dto.flexibility = end.diff(start).as('minutes');
    } catch (e: any) {
        const status = e instanceof CustomError ? e.statusCode : 400;
        res.status(status).json({message: e.message});
        return;
    }

    // Attach to request for downstream controller
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).generateFlexDto = dto;
    next();
}


