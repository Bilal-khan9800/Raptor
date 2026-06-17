// import {TripResourceRepository} from "../database_configuration/repository/tripResource.repository";
// import {SessionRepository} from "../database_configuration/repository/session.repository";
// import {CustomError, RouteResourceDto, RouteResourceForm, SessionDto} from "../util/interface.utility";
//
// export class RouteResourceService {
//
//     private routeResourceRepository: TripResourceRepository;
//
//     constructor() {
//         this.routeResourceRepository = new TripResourceRepository();
//     }
//
//     // route resource can either be listed by admin or specific account admin
//     async listRouteResources(pageNumber: number, sessionToken: string, accountId: number | undefined): Promise<any> {
//         let routeResourceList: RouteResourceDto[];
//         // If we did not get an account id then take id from account using session token
//         if (!accountId) {
//             const account: SessionDto | null = await new SessionRepository().findSession({
//                 where: {
//                     sessionToken: sessionToken,
//                 },
//                 attributes: ["sessionId"],
//                 include: [
//                     {
//                         association: "user",
//                         required: true,
//                         attributes: ["userId", "accountId"],
//                         include: [
//                             {
//                                 association: "role",
//                                 required: true,
//                                 attributes: ["roleType"]
//                             }
//                         ]
//                     },
//                 ],
//             });
//
//
//             if (!account) {
//                 throw new CustomError("User either not logged or do not have privileges to access or create resource", 400);
//             }
//
//             // In case if admin is asking for resource list then fetch all route resources.
//             if (["Admin"].includes(account.user?.role?.roleType ?? "")) {
//                 routeResourceList = await this.routeResourceRepository.findRouteResources({
//                     order: [["routeResourceId", "ASC"]],
//                     limit: 10,
//                     offset: (pageNumber - 1) * 10,
//                     attributes: ["routeResourceId", "resourceDescription", "defCapacity", "defMaxWait", "accountId"]
//                 });
//
//                 // If a account admin is logged in then show only resources associated to this account.
//             } else {
//                 routeResourceList = await this.routeResourceRepository.findRouteResources({
//                     order: [["routeResourceId", "ASC"]],
//                     limit: 10,
//                     offset: (pageNumber - 1) * 10,
//                     attributes: ["routeResourceId", "resourceDescription", "defCapacity", "defMaxWait", "accountId"],
//                     where: {
//                         accountId: account.user?.accountId
//                     }
//                 });
//             }
//             // If account id was already provided. Then we don't care if request came from admin side or user side.
//         } else {
//             routeResourceList = await this.routeResourceRepository.findRouteResources({
//                 order: [["routeResourceId", "ASC"]],
//                 limit: 10,
//                 offset: (pageNumber - 1) * 10,
//                 attributes: ["routeResourceId", "resourceDescription", "defCapacity", "defMaxWait", "accountId"],
//                 where: {
//                     accountId: accountId
//                 }
//             });
//         }
//
//         if (routeResourceList.length < 1) {
//             throw new CustomError("No RouteResource Found", 404);
//         }
//
//         return {status: 200, data: {routeResources: routeResourceList}};
//     }
//
//     async createRouteResource(routeResourceFormData: RouteResourceForm, accountId: number | undefined, sessionToken: string): Promise<void> {
//         // find session and get user id, account id as this will be used if a user is logged in as admin it
//         //  will have a commercial/transit account id to associate that route to.
//         const session: SessionDto | null = await new SessionRepository().findSession({
//             where: {
//                 sessionToken: sessionToken,
//             },
//             include: [
//                 {
//                     association: "user",
//                     required: true,
//                     attributes: ["email", "userId", "accountId"],
//                     include: [
//                         {
//                             association: "role",
//                             required: true,
//                             attributes: ["roleType"]
//                         },
//                     ],
//                 },
//             ],
//         });
//         // If user was not logged in at all. How he managed to bypass auth middleware. :]
//         if (!session) {
//             throw new CustomError("Session not found", 404);
//         }
//         // if a user role is not admin, then get the selected user account id
//         if (session.user?.role?.roleType !== "Admin") {
//             accountId = session.user?.accountId;
//         } else if (!accountId) { // else if a role was admin and accountId not provided still throw error to provide id
//             throw new CustomError("Transit/Commercial/Patron account id not provided", 409);
//         }
//
//         await this.routeResourceRepository.createRouteResource({
//             resourceDescription: routeResourceFormData.resourceDescription,
//             defCapacity: routeResourceFormData.defCapacity,
//             defMaxWait: routeResourceFormData.defMaxWait,
//             accountId: accountId
//         }, {
//             fields: ["resourceDescription", "defCapacity", "defMaxWait", "accountId"]
//         });
//     }
//
//     async updateRouteResource(routeResourceId: number, routeResourceFormData: RouteResourceForm, sessionToken: string): Promise<void> {
//         // create initial object for where condition. As we want to update a certain resource.
//         let whereCondition: Record<string, any> = {
//             where: {
//                 routeResourceId: routeResourceId
//             }
//         };
//         // get user id and role against the current user session.
//         const account: SessionDto | null = await new SessionRepository().findSession({
//             where: {
//                 sessionToken: sessionToken,
//             },
//             attributes: ["sessionId"],
//             include: [
//                 {
//                     association: "user",
//                     required: true,
//                     attributes: ["userId", "accountId"],
//                     include: [
//                         {
//                             association: "role",
//                             required: true,
//                             attributes: ["roleType"]
//                         }
//                     ]
//                 },
//             ],
//         });
//
//         // If user is not an admin then we check if resource is associated with user or not.
//         if (account?.user?.role?.roleType !== "Admin") {
//             whereCondition.include = [
//                 {
//                     association: "resourceAccount",
//                     required: true,
//                     attributes: [],
//                     include: [
//                         {
//                             association: "users",
//                             required: true,
//                             attributes: [],
//                             include: [
//                                 {
//                                     association: "sessions",
//                                     required: true,
//                                     where: {
//                                         sessionToken: sessionToken
//                                     },
//                                     attributes: []
//                                 }
//                             ]
//                         }
//                     ]
//
//                 }
//             ]
//         }
//
//         // finally get the resource.
//         const routeResource: RouteResourceDto | null = await this.routeResourceRepository.findRouteResource(whereCondition);
//
//         // If resource was not associated with current user or resource id was incorrect.
//         if (!routeResource) {
//             throw new CustomError("No Route Resource exists with this id", 404);
//         }
//
//         // finally update the resource.
//         await this.routeResourceRepository.updateRouteResource(routeResourceFormData, {
//             routeResourceId: routeResourceId
//         });
//     }
//
//     async getRouteResourceCount(sessionToken: string, accountId: number | undefined): Promise<Record<string, any>> {
//         let routeResourcesCount: number;
//
//         // if account id is not given then we assume that this request was not generated by admin.
//         if (!accountId) {
//             // get the user.
//             const account: SessionDto | null = await new SessionRepository().findSession({
//                 where: {
//                     sessionToken: sessionToken,
//                 },
//                 attributes: ["sessionId"],
//                 include: [
//                     {
//                         association: "user",
//                         required: true,
//                         attributes: ["userId", "accountId"],
//                         include: [
//                             {
//                                 association: "role",
//                                 required: true,
//                                 attributes: ["roleType"]
//                             }
//                         ]
//                     },
//                 ],
//             });
//
//             // still if account not found means user not authenticated or authorized.
//             if (!account) {
//                 throw new CustomError("User either not logged or do not have priviliges to access or create resource", 400);
//             }
//             // If request by admin then count all resources.
//             if (["Admin"].includes(account.user?.role?.roleType ?? "")) {
//                 routeResourcesCount = await this.routeResourceRepository.countRouteResources({});
//             } else { // If by user then count only those associated to user.
//                 routeResourcesCount = await this.routeResourceRepository.countRouteResources({
//                     include: [
//                         {
//                             association: "resourceAccount",
//                             required: true,
//                             attributes: [],
//                             include: [
//                                 {
//                                     association: "users",
//                                     required: true,
//                                     attributes: [],
//                                     include: [
//                                         {
//                                             association: "sessions",
//                                             required: true,
//                                             where: {
//                                                 sessionToken: sessionToken
//                                             },
//                                             attributes: []
//                                         }
//                                     ]
//                                 }
//                             ]
//
//                         }
//                     ]
//                 });
//             }
//         } else {
//             // then means just give resources associated with account id
//             routeResourcesCount = await this.routeResourceRepository.countRouteResources({
//                 where: {
//                     accountId: accountId
//                 }
//             });
//         }
//
//         return {status: 200, data: {routeResourcesCount: Math.ceil(routeResourcesCount)}};
//     }
//
//     async deleteRouteResourceById(routeResourceId: number, sessionToken: string): Promise<Record<string, any>> {
//
//         let whereCondition: Record<string, any> = {
//             where: {
//                 routeResourceId: routeResourceId
//             }
//         };
//         const account: SessionDto | null = await new SessionRepository().findSession({
//             where: {
//                 sessionToken: sessionToken,
//             },
//             attributes: ["sessionId"],
//             include: [
//                 {
//                     association: "user",
//                     required: true,
//                     attributes: ["userId", "accountId"],
//                     include: [
//                         {
//                             association: "role",
//                             required: true,
//                             attributes: ["roleType"]
//                         }
//                     ]
//                 },
//             ],
//         });
//
//         // If request generated by user. Then check if resource belongs to user.
//         if (account?.user?.role?.roleType !== "Admin") {
//             whereCondition.include = [
//                 {
//                     association: "resourceAccount",
//                     required: true,
//                     attributes: [],
//                     include: [
//                         {
//                             association: "users",
//                             required: true,
//                             attributes: [],
//                             include: [
//                                 {
//                                     association: "sessions",
//                                     required: true,
//                                     where: {
//                                         sessionToken: sessionToken
//                                     },
//                                     attributes: []
//                                 }
//                             ]
//                         }
//                     ]
//
//                 }
//             ]
//         }
//
//         const routeResourceToDelete: RouteResourceDto | null = await this.routeResourceRepository.findRouteResource(whereCondition);
//
//         if (!routeResourceToDelete) {
//             throw new CustomError("No Route Resource exists with this id", 400);
//         }
//
//         // Check if resource existed or it was deleted successfully.
//         const deletedRouteResourceCount: number = await this.routeResourceRepository.deleteRouteResource({
//             where: {
//                 routeResourceId: routeResourceId
//             }
//         });
//         if (deletedRouteResourceCount) {
//             return {status: 200, data: {message: "Route Resource Deleted Successfully"}};
//         } else {
//             throw new CustomError("No Route Resource exists with this id", 404);
//         }
//     }
//
//     // [2024.08.26 HH] Need to check where it is used.
//     async listRouteResourceOptions(sessionToken: string): Promise<Record<string, any>> {
//         const searchConditions: Record<string, any> = {
//             attributes: ["routeResourceId", "routeResourceName"],
//             where: {},
//             include: [
//                 {
//                     association: "resourceAccount",
//                     required: true,
//                     attributes: [],
//                     include: [
//                         {
//                             association: "users",
//                             required: true,
//                             attributes: [],
//                             include: [
//                                 {
//                                     association: "sessions",
//                                     required: true,
//                                     where: {
//                                         sessionToken: sessionToken
//                                     },
//                                     attributes: []
//                                 }
//                             ]
//                         }
//                     ]
//
//                 }
//             ],
//             order: [["routeResourceId", "ASC"]],
//         };
//         const routeResourceOptionList: RouteResourceDto[] = await this.routeResourceRepository.findRouteResources(searchConditions);
//
//         if (routeResourceOptionList.length < 1) {
//             throw new CustomError("No Rate Plan Option Found", 404);
//         }
//
//         return {status: 200, data: {routeResourceOptions: routeResourceOptionList}};
//     }
// }