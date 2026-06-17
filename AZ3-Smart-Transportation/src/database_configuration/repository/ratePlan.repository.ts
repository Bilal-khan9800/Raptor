// import {RatePlan} from "../db.config"
// import {RatePlanDto} from "../../util/interface.utility";
//
// export class RatePlanRepository {
//     constructor() {
//     }
//
//     async findRatePlans(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<RatePlanDto>> {
//         const ratePlanList: RatePlan[] = await RatePlan.findAll(whereConditionPaginatedDtod);
//         return ratePlanList.map(ratePlan => ratePlan.toJSON());
//     }
//
//     async createRatePlan(ratePlanToCreate: Record<string, any>, associations: Record<string, any>): Promise<RatePlanDto> {
//         const createdratePlan: RatePlan | null = await RatePlan.create(ratePlanToCreate, associations);
//         return createdratePlan?.toJSON() as RatePlanDto ?? null;
//     }
//
//     async updateRatePlan(ratePlanToUpdate: Record<string, any>, whereCondition: Record<string, any>): Promise<void> {
//         await RatePlan.update(ratePlanToUpdate, { where: whereCondition });
//     }
//
//     async findRatePlan(whereCondition: Record<string, any>): Promise<RatePlanDto | null> {
//
//         const ratePlan: RatePlan | null = await RatePlan.findOne(whereCondition);
//
//         return ratePlan?.toJSON() as RatePlanDto ?? null;
//     }
//
//     async deleteRatePlan(destroyCondition: Record<string, any>): Promise<number> {
//         return await RatePlan.destroy(destroyCondition);
//     }
//
//     async countRatePlans(whereCondition: Record<string, any>): Promise<number> {
//         return await RatePlan.count(whereCondition);
//     }
//
// }