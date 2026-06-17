// import {TripNodeMapping} from "../db.config"
// import {TripDto} from "../../util/interface.utility";
//
// export class TripNodeMappingRepository {
//     constructor() {
//     }
//
//     async findAllTrip(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<TripDto>> {
//         const tripList: TripNodeMapping[] = await TripNodeMapping.findAll(whereConditionPaginatedDtod);
//         return tripList.map(tripNodeMapping => tripNodeMapping.toJSON());
//     }
//
//     async createTripNodeMapping(tripNodeMappingToCreate: Record<string, any>, associations: Record<string, any>): Promise<TripDto> {
//         const createdTripNodeMapping: TripNodeMapping | null = await TripNodeMapping.create(tripNodeMappingToCreate, associations);
//         return createdTripNodeMapping?.toJSON() as TripDto ?? null;
//     }
//
//     async updateTripNodeMapping(tripNodeMappingToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
//         await TripNodeMapping.update(tripNodeMappingToUpdate, {where: whereCondition});
//     }
//
//     async deleteTripNodeMapping(destroyCondition: Record<string, any>): Promise<number> {
//         return await TripNodeMapping.destroy(destroyCondition)
//     }
//
//     async findTripNodeMapping(whereCondition: Record<string, any>): Promise<TripDto | null> {
//         const tripNodeMapping: TripNodeMapping | null = await TripNodeMapping.findOne(whereCondition);
//         return tripNodeMapping?.toJSON() as TripDto ?? null;
//     }
//
//     async countTrip(whereCondition: Record<string, any>): Promise<number> {
//         return await TripNodeMapping.count(whereCondition);
//     }
//
//     async batchImportTripNodeMappings(tripNodeMappings: Array<Record<string, any>>, _opType: string | null = null): Promise<Array<Record<string, any>>> {
//         try {
//             let options: any = {returning: ["mappingId", "tripNodeId", "agencyNodeId"]}
//             // if (opType === "update") {
//             //     options["updateOnDuplicate"] = ["systemNodeId", "agencyNodeId"]
//             //     options["conflictAttributes"] = ["mappingId"]
//             //     // options["validate"] = true
//             //     options["fields"] = ["systemNodeId", "agencyNodeId"]
//             // } else {
//             //     options["ignoreDuplicates"] = true
//             // }
//
//             const createdTripNodeMappingIds: Array<any> = await TripNodeMapping.bulkCreate(tripNodeMappings, options);
//             //     {
//             //     // validate: true, fields: ["drouteId", "outbDriverId", "nodeId", "arrivalTime", "departureTime", "maxWait", "rank", "capacity", "capacityUsed", "cumDistance", "cumTime", "status"],
//             //     transaction,
//             //     returning: ["tripNodeId"]
//             // });
//             return createdTripNodeMappingIds.map(tripNodeMapping => ({
//                 mappingId: tripNodeMapping.mappingId,
//                 tripNodeId: tripNodeMapping.tripNodeId,
//                 agencyNodeId: tripNodeMapping.agencyNodeId
//             }));
//         } catch (error: any) {
//             return [];
//         }
//     }
// }