// import {TripTemplate} from "../db.config"
// import {TripTemplateDto} from "../../util/interface.utility";
//
// export class TripTemplateRepository {
//     constructor() {
//     }
//
//     async findTripTemplates(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<TripTemplateDto>> {
//         const tripTemplateList: TripTemplate[] = await TripTemplate.findAll(whereConditionPaginatedDtod);
//         return tripTemplateList.map(tripTemplate => tripTemplate.toJSON());
//     }
//
//     async findTripTemplateByPK(tripTemplateId: number, attributes: Array<string> = []): Promise<TripTemplateDto | null> {
//         if (attributes.length > 0) {
//             const tripTemplate: TripTemplate | null = await TripTemplate.findByPk(tripTemplateId, { attributes: attributes });
//             return tripTemplate?.toJSON() as TripTemplateDto ?? null;
//         }
//         const tripTemplate: TripTemplate | null = await TripTemplate.findByPk(tripTemplateId);
//         return tripTemplate?.toJSON() as TripTemplateDto ?? null;
//     }
//
//     async createTripTemplate(tripTemplateToCreate: Record<string, any>, associations: Record<string, any>): Promise<TripTemplateDto> {
//         const createdTripTemplate: TripTemplate | null = await TripTemplate.create(tripTemplateToCreate, associations);
//         return createdTripTemplate?.toJSON() as TripTemplateDto ?? null;
//     }
//
//     async updateTripTemplate(tripTemplateToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
//         await TripTemplate.update(tripTemplateToUpdate, { where: whereCondition });
//     }
//
//     async findTripTemplate(whereCondition: Record<string, any>): Promise<TripTemplateDto | null> {
//         const tripTemplate: TripTemplate | null = await TripTemplate.findOne(whereCondition);
//         return tripTemplate?.toJSON() as TripTemplateDto ?? null;
//     }
//
//     async deleteTripTemplate(destroyCondition: Record<string, any>): Promise<number> {
//         return await TripTemplate.destroy(destroyCondition);
//     }
//
//     async countTripTemplates(whereCondition: Record<string, any>): Promise<number> {
//         return await TripTemplate.count(whereCondition);
//     }
//
// }