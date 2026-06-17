// import {TripTemplateRepository} from "../database_configuration/repository/tripTemplate.repository";
// import {CustomError, RouteTemplateDto, RouteTemplateForm} from "../util/interface.utility";
//
// export class RouteTemplateService {
//
//     private routeTemplateRepository: TripTemplateRepository;
//
//     constructor() {
//         this.routeTemplateRepository = new TripTemplateRepository();
//     }
//
//     async listRouteTemplates(pageNumber: number): Promise<any> {
//         const routeTemplateList: Array<RouteTemplateDto> = await this.routeTemplateRepository.findRouteTemplates({
//             where: {},
//             order: [["routeTemplateId", "ASC"]],
//             limit: 10,
//             offset: (pageNumber - 1) * 10
//         });
//
//         if (routeTemplateList.length < 1) {
//             throw new CustomError("No RouteTemplate Found", 404);
//         }
//
//         await Promise.all(routeTemplateList.map(async (routeTemplate: RouteTemplateDto) => {
//             routeTemplate.fixedRoute = routeTemplate.fixedRoute ? "Yes" : "No";
//             routeTemplate.gisRenderUsingRoad = routeTemplate.gisRenderUsingRoad ? "Yes" : "No";
//         }));
//
//         return { status: 200, data: { routeTemplates: routeTemplateList } };
//     }
//
//     async createRouteTemplate(routeTemplateFormData: RouteTemplateForm): Promise<void> {
//
//         await this.routeTemplateRepository.createRouteTemplate(routeTemplateFormData, {
//             fields: ["description", "fixedRoute", "defCapacity", "defMaxWait", "gisRenderUsingRoad", "logo"]
//         });
//     }
//
//     async updateRouteTemplate(routeTemplateId: number, routeTemplateFormData: RouteTemplateForm): Promise<void> {
//         const routeTemplateToUpdate: RouteTemplateDto | null = await this.routeTemplateRepository.findRouteTemplate({
//             where: {
//                 routeTemplateId: routeTemplateId
//             }
//         });
//         if (!routeTemplateToUpdate) {
//             throw new CustomError("No RouteTemplate exists with this id", 404);
//         }
//
//         await this.routeTemplateRepository.updateRouteTemplate(routeTemplateFormData, {
//             routeTemplateId: routeTemplateId
//         });
//     }
//
//     async getRouteTemplateCount(): Promise<Record<string, any>> {
//         let routeTemplatesCount: number;
//
//         routeTemplatesCount = await this.routeTemplateRepository.countRouteTemplates({});
//
//         return { status: 200, data: { routeTemplatesCount: Math.ceil(routeTemplatesCount) } };
//     }
//
//     async deleteRouteTemplateById(routeTemplateId: number): Promise<Record<string, any>> {
//         const routeTemplateToDelete: RouteTemplateDto | null = await this.routeTemplateRepository.findRouteTemplate({
//             where: {
//                 routeTemplateId: routeTemplateId
//             }
//         });
//         if (!routeTemplateToDelete) {
//             throw new CustomError("No RouteTemplate exists with this id", 404);
//         }
//
//         const deleterouteTemplateCount: number = await this.routeTemplateRepository.deleteRouteTemplate({
//             where: {
//                 routeTemplateId: routeTemplateId
//             }
//         });
//         if (deleterouteTemplateCount) {
//             return { status: 200, data: { message: "RouteTemplate Deleted Successfully" } };
//         } else {
//             throw new CustomError("No RouteTemplate exists with this id", 404);
//         }
//     }
//
//     async listRouteTemplateOptions(): Promise<Record<string, any>> {
//         const searchConditions: Record<string, any> = {
//             attributes: ["routeTemplateId", "description"],
//             where: {},
//             order: [["routeTemplateId", "ASC"]],
//         };
//         const routeTemplateOptionList: RouteTemplateDto[] = await this.routeTemplateRepository.findRouteTemplates(searchConditions);
//
//         if (routeTemplateOptionList.length < 1) {
//             throw new CustomError("No Drive route template Option Found", 404);
//         }
//
//         return { status: 200, data: { routeTemplateOptions: routeTemplateOptionList } };
//     }
// }