// import {TripResource} from "../db.config"
// import {TripResourceDto} from "../../util/interface.utility";
//
// export class TripResourceRepository {
//     constructor() {
//     }
//
//     async findTripResources(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<TripResourceDto>> {
//         const tripResourceList: TripResource[] = await TripResource.findAll(whereConditionPaginatedDtod);
//         return tripResourceList.map(tripResource => tripResource.toJSON());
//     }
//
//     async createTripResource(tripResourceToCreate: Record<string, any>, associations: Record<string, any>): Promise<TripResourceDto> {
//         const createdTripResource: TripResource | null = await TripResource.create(tripResourceToCreate, associations);
//         return createdTripResource?.toJSON() as TripResourceDto ?? null;
//     }
//
//     async updateTripResource(tripResourceToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
//         await TripResource.update(tripResourceToUpdate, { where: whereCondition });
//     }
//
//     async findTripResource(whereCondition: Record<string, any>): Promise<TripResourceDto | null> {
//
//         const tripResource: TripResource | null = await TripResource.findOne(whereCondition);
//
//         return tripResource?.toJSON() as TripResourceDto ?? null;
//     }
//
//     async deleteTripResource(destroyCondition: Record<string, any>): Promise<number> {
//         return await TripResource.destroy(destroyCondition);
//     }
//
//     async countTripResources(whereCondition: Record<string, any>): Promise<number> {
//         return await TripResource.count(whereCondition);
//     }
// }