// import {RouteRepository} from "../database_configuration/repository/route.repository";
// import {TripNodeRepository} from "../database_configuration/repository/tripNode.repository";
// import {SessionRepository} from "../database_configuration/repository/session.repository";
// import {normalizeTimeZone} from "../util/helper.utility";
// import {CustomError, RouteAssociatedNodeDto, RouteNodeAssociatedRouteDto, SessionDto} from "../util/interface.utility";
//
// export class RouteNodeService {
//
//     private routeRepository: RouteRepository;
//     private routeNodeRepository: TripNodeRepository;
//
//     constructor() {
//         this.routeRepository = new RouteRepository();
//         this.routeNodeRepository = new TripNodeRepository();
//     }
//
//     async listRouteNodesByRouteId(routeId: number, pageNumber: number, sessionToken: string): Promise<Record<string, any>> {
//         const session: SessionDto | null = await new SessionRepository().findSession({
//             where: {
//                 sessionToken: sessionToken,
//             },
//             include: [
//                 {
//                     association: "user",
//                     required: true,
//                     attributes: ["timeZone"]
//                 },
//             ],
//         });
//
//         const routeNodeList: RouteNodeAssociatedRouteDto[] = await this.routeNodeRepository.findRouteNodes({
//             where: {
//                 routeId: routeId,
//                 // status: {
//                 //     [Op.ne]: "LOCKED"
//                 // }
//             },
//             attributes: {exclude: ["routeId", "outbResourceId", "nodeId"]},
//             include: [{
//                 association: "routeNode",
//                 attributes: ["nodeId", "location", "description"]
//             },
//                 {
//                     association: "route",
//                     attributes: ["routeId", "routeName", "dbmTag"]
//                 },
//                 {
//                     association: "routeResource",
//                     attributes: ["routeResourceId", "resourceDescription"]
//
//                 },
//             ],
//             order: [["rank", "ASC"]],
//             limit: 10,
//             offset: (pageNumber - 1) * 10,
//         });
//
//         if (routeNodeList.length < 1) {
//             throw new CustomError("No Driver Route Node Found", 404);
//         }
//
//         const parentRoute: RouteAssociatedNodeDto | null = await this.routeRepository.findRouteByPK(routeId, ["routeId", "routeName", "dbmTag"]);
//
//         routeNodeList.map(async (routeNode) => {
//             routeNode.departureTime = routeNode.departureTime ? normalizeTimeZone(routeNode.departureTime as string, session?.user?.timeZone ?? "America/Los_Angeles") : routeNode.departureTime;
//             routeNode.arrivalTime = routeNode.arrivalTime ? normalizeTimeZone(routeNode.arrivalTime as string, session?.user?.timeZone ?? "America/Los_Angeles") : routeNode.arrivalTime;
//         });
//
//         return {status: 200, data: {routeNodes: routeNodeList, route: parentRoute}};
//     }
//
//     async getRouteNodePageCount(routeId: number): Promise<Record<string, any>> {
//         let routeNodesCount: number;
//
//         routeNodesCount = await this.routeNodeRepository.countRouteNodes({
//             where: {
//                 routeId: routeId,
//                 // status: {
//                 //     [Op.ne]: "LOCKED"
//                 // }
//             }
//         });
//
//         return {status: 200, data: {routeNodesCount: Math.ceil(routeNodesCount)}};
//     }
// }
