import fs from 'fs';
import path from 'path';

const LOG_DIR = path.join(__dirname, '..', 'logs', 'gtfsSyncLogs');

// Global log variables
let logStream: fs.WriteStream | null = null;
let loggedEntities = new Set<string>();
let lastLoggedAgency: string | number | null = null;

const MAIN_ENTITIES = new Set<string>([
    'agency',
    'agencynode',
    'trip',
    'route',
    'tripnode',
    'zone',
    'calendarservice',
    'calendarservicedate',
    'shape',
    'shapepoint',
    'fareattribute',
    'fareridercategory',
    'farerule'
]);

function isMainEntity(entityType: string): boolean {
    // Handle null/undefined cases
    if (!entityType) return false;

    const normalizedType = entityType
        .toLowerCase()
        .replace(/s$/, '')
        .replace(/entity$/, '');

    return MAIN_ENTITIES.has(normalizedType);
}


// Helper type for basic value types
type BasicValueType = string | number | boolean | null | undefined;

function extractBasicAttributes(
    obj: any,
    isUpdate: boolean = false,
    isNewValueInUpdate: boolean = false
): Record<string, BasicValueType> {
    if (!obj) return {};

    const basicAttributes: Record<string, BasicValueType> = {};

    for (const [key, value] of Object.entries(obj)) {
        // Special handling for new values in Update operations only
        if (isUpdate && isNewValueInUpdate) {
            switch (key) {
                case 'shapeId':
                    basicAttributes[key] = obj.shape?.id ?? value;
                    continue;
                case 'calendarServiceId':
                    basicAttributes[key] = obj.calendarService?.calendarServiceId ?? value;
                    continue;
                case 'originNodeId':
                    basicAttributes[key] = obj.agencyNode?.id ?? value;
                    continue;
                case 'destinationNodeId':
                    basicAttributes[key] = obj.agencyNode?.id ?? value;
                    continue;
                case 'routeId':
                    basicAttributes[key] = obj.route?.id ?? value;
                    continue;
                case 'agencyNodeId':
                    basicAttributes[key] = obj.agencyNode?.id ?? value;
                    continue;
                case 'tripId':
                    basicAttributes[key] = obj.trip?.id ?? value;
                    continue;
            }
        }

        // Skip reference fields
        if ([
            'trips', 'trip', 'route', 'agencyParentNode',
            'systemParentNode', 'originNode', 'agencyNodes',
            'destinationNode', 'tripNodes', 'calendarServiceDates',
            'shapePoints', 'shape', 'fareRiderCategories',
            'calendarService', 'agencyNode'
        ].includes(key)) {
            continue;
        }

        // Skip if value is an object (but allow null)
        if (value !== null && typeof value === 'object') {
            continue;
        }

        // Include only basic types
        if (value === null ||
            typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'boolean') {
            basicAttributes[key] = value;
        }
    }

    return basicAttributes;
}

function getLogStream(): fs.WriteStream {
    if (!logStream) {
        // Ensure log directory exists
        if (!fs.existsSync(LOG_DIR)) {
            fs.mkdirSync(LOG_DIR, {recursive: true});
        }

        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const logFileName = path.join(LOG_DIR, `${timestamp}.log`);

        logStream = fs.createWriteStream(logFileName, {flags: 'a'});

        logStream.on('error', (err) => {
            console.error('Error writing to log stream:', err);
        });
    }
    return logStream;
}

export function writeToLogBuffer(
    agencyName: string | number,
    logType: string,
    entityId: string | number | "No Changes" | "Initial Insert",
    operationType: string,
    message?: string,
    oldValue?: any,
    newValue?: any
) {
    const stream = getLogStream();

    if (logType === "INFO" && (entityId === "No Changes" || entityId === "Initial Insert")) {
        let infoMessage = `\n============================\n`;
        infoMessage += `Agency: ${agencyName}\n`;
        infoMessage += `${message ?? "No additional information provided."}\n`;
        infoMessage += `============================\n\n`;
        stream.write(infoMessage);
        return;
    }


    // Skip logging if not a main entity
    if (!isMainEntity(logType)) return;

    const entityKey = `${logType.toLowerCase()}-${entityId}`;

    if (loggedEntities.has(entityKey)) return;

    const isUpdate = operationType === 'Update';

    // Extract basic attributes from old and new values
    const formattedOldValue = oldValue ? extractBasicAttributes(oldValue, false, false) : null;
    const formattedNewValue = newValue ? extractBasicAttributes(newValue, true, isUpdate) : null;

    let logMessage = '';

    if (lastLoggedAgency !== agencyName) {
        logMessage += `\n============================\n`;
        logMessage += `Agency: ${agencyName}\n`;
        logMessage += `============================\n\n`;
        lastLoggedAgency = agencyName;
    }

    logMessage += `${operationType} | ${logType} (ID: ${entityId})\n` +
        (formattedOldValue ? `OLD: ${JSON.stringify(formattedOldValue, null, 2)}\n` : '') +
        (formattedNewValue ? `NEW: ${JSON.stringify(formattedNewValue, null, 2)}\n` : '') +
        '------------------------------------------------------\n\n';

    stream.write(logMessage);
    loggedEntities.add(entityKey);
}

export function flushLogBuffer() {
    if (logStream) {
        logStream.end();
        logStream = null;
    }
    loggedEntities.clear();
    lastLoggedAgency = null;
}
