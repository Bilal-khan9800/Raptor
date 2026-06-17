// import {RatePlanRepository} from "../database_configuration/repository/ratePlan.repository";
// import {CustomError, RatePlanDto, RatePlanForm} from "../util/interface.utility";
//
// export class RatePlanService {
//
//     private ratePlanRepository: RatePlanRepository;
//
//     constructor() {
//         this.ratePlanRepository = new RatePlanRepository();
//     }
//
//     async listRatePlans(pageNumber: number): Promise<any> {
//         const ratePlanList: RatePlanDto[] = await this.ratePlanRepository.findRatePlans({
//             where: {},
//             order: [["ratePlanId", "ASC"]],
//             limit: 10,
//             offset: (pageNumber - 1) * 10
//         });
//
//         if (ratePlanList.length < 1) {
//             throw new CustomError("No RatePlan Found", 404);
//         }
//
//         return {status: 200, data: {ratePlans: ratePlanList}};
//     }
//
//     async createRatePlan(ratePlanFormData: RatePlanForm): Promise<void> {
//
//         await this.ratePlanRepository.createRatePlan(ratePlanFormData, {
//             fields: ["ratePlanName", "rideCostPerMile", "rideCostPerMinute", "driveCostPerMile", "driveCostPerMinute"]
//         });
//     }
//
//     async updateRatePlan(ratePlanId: number, ratePlanFormData: RatePlanForm): Promise<void> {
//         const ratePlanToUpdate: RatePlanDto | null = await this.ratePlanRepository.findRatePlan({
//             where: {
//                 ratePlanId: ratePlanId
//             }
//         });
//         if (!ratePlanToUpdate) {
//             throw new CustomError("No RatePlan exists with this id", 404);
//         }
//
//         await this.ratePlanRepository.updateRatePlan(ratePlanFormData, {
//             ratePlanId: ratePlanId
//         });
//     }
//
//     async getRatePlanCount(): Promise<Record<string, any>> {
//         let ratePlansCount: number;
//
//         ratePlansCount = await this.ratePlanRepository.countRatePlans({});
//
//         return {status: 200, data: {ratePlansCount: Math.ceil(ratePlansCount)}};
//     }
//
//     async deleteRatePlanById(ratePlanId: number): Promise<Record<string, any>> {
//         const ratePlanToDelete: RatePlanDto | null = await this.ratePlanRepository.findRatePlan({
//             where: {
//                 ratePlanId: ratePlanId
//             }
//         });
//         if (!ratePlanToDelete) {
//             throw new CustomError("No RatePlan exists with this id", 404);
//         }
//
//         const deletedRatePlanCount: number = await this.ratePlanRepository.deleteRatePlan({
//             where: {
//                 ratePlanId: ratePlanId
//             }
//         });
//         if (deletedRatePlanCount) {
//             return {status: 200, data: {message: "RatePlan Deleted Successfully"}};
//         } else {
//             throw new CustomError("No RatePlan exists with this id", 404);
//         }
//     }
//
//     // When creating/ updating a user from admin side we need list of rate plans to associate with user.
//     async listRatePlanOptions(): Promise<Record<string, any>> {
//         // get list of rate plan name and id
//         const searchConditions: Record<string, any> = {
//             attributes: ["ratePlanId", "ratePlanName"],
//             where: {},
//             order: [["ratePlanId", "ASC"]],
//         };
//         const ratePlanOptionList: RatePlanDto[] = await this.ratePlanRepository.findRatePlans(searchConditions);
//
//         if (ratePlanOptionList.length < 1) {
//             throw new CustomError("No Rate Plan Option Found", 404);
//         }
//
//         return {status: 200, data: {ratePlanOptions: ratePlanOptionList}};
//     }
// }