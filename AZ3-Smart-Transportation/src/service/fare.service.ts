import {CustomError, FareRuleDto, PatronMappingAgencyRiderCategoryDto,} from "../util/interface.utility";

import {FareRulesRepository} from "../database_configuration/repository/fareRules.repository";
import {TripRepository} from "../database_configuration/repository/trip.repository";
import {AgencyNodeRepository} from "../database_configuration/repository/agencyNode.repository";
import {FareRiderCategoryRepository} from "../database_configuration/repository/fareRiderCategory.repository";
import {
    PatronMappingAgencyRiderCategoryRepository
} from "../database_configuration/repository/patronMappingAgencyRiderCategory.repository";
import FareAttribute from "../database_configuration/model/fareAttribute.model";
//import AgencyAccount from "../database_configuration/model/agencyAccount.model";
import {Op, Sequelize} from "sequelize";
import {parseCSV} from "../util/helper.utility";
import {Parser} from "json2csv";

export class FareService {
    private fareRuleRepository: FareRulesRepository;
    private tripRepository: TripRepository;
    private agencyNodeRepository: AgencyNodeRepository;
    private patronMappingAgencyRiderCategoryRepository: PatronMappingAgencyRiderCategoryRepository;
    private fareRiderCategoryRepository: FareRiderCategoryRepository;

    constructor() {
        this.fareRuleRepository = new FareRulesRepository();
        this.tripRepository = new TripRepository();
        this.agencyNodeRepository = new AgencyNodeRepository();
        this.fareRiderCategoryRepository = new FareRiderCategoryRepository();
        this.patronMappingAgencyRiderCategoryRepository =
            new PatronMappingAgencyRiderCategoryRepository();
    }

    // async listRouteFares(routeId: number): Promise<any> {
    //     const fareRuleList: Array<FareRuleDto> = await this.fareRuleRepository.findAllFareRules({
    //         where: {
    //             routeId: routeId,
    //         },
    //         order: [["fareRuleId", "ASC"]],
    //         include: [
    //             {
    //                 association: "fareAttribute",
    //                 require: false,
    //                 include: [
    //                     {
    //                         association: "fareCategories",
    //                         require: false
    //                     }
    //                 ]
    //             }
    //         ]
    //     });

    //     if (fareRuleList.length < 1) {
    //         throw new CustomError("No Fare Rule Found", 404);
    //     }

    //     return {status: 200, data: {fareRules: fareRuleList}};
    // }

    async listRouteFares(routeId: number): Promise<any> {
        // Step 1: Try fetching fare rules directly using routeId
        let fareRuleList: Array<FareRuleDto> =
            await this.fareRuleRepository.findAllFareRules({
                where: {routeId: routeId},
                order: [["fareRuleId", "ASC"]],
                include: [
                    {
                        association: "fareAttribute",
                        required: false,
                        include: [
                            {
                                association: "fareCategories",
                                required: false,
                            },
                        ],
                    },
                ],
            });

        //Step 2: If fare rules are found, return them
        if (fareRuleList.length > 0) {
            return {status: 200, data: {fareRules: fareRuleList}};
        }

        // Step 3: No fare rules found, so find trips associated with the route
        const trips = await this.tripRepository.findTrips({
            where: {routeId: routeId},
            include: [{association: "tripNodes", required: true}],
        });

        if (!trips.length) {
            throw new CustomError("No trips found for this route", 404);
        }

        // Step 4: Extract tripNode IDs from trips
        const agencyNodeIds = [
            ...new Set(
                trips.flatMap((trip) =>
                    trip?.tripNodes?.map((node) => node.agencyNodeId)
                )
            ),
        ];

        // // Step 5: Find agency nodes linked to these trip nodes
        const agencyNodes = await this.agencyNodeRepository.findAgencyNodes({
            where: {id: agencyNodeIds},
            include: [{association: "zone", required: true}],
        });

        if (!agencyNodes.length) {
            throw new CustomError("No agency nodes found for this route", 400);
        }

        // // Step 6: Extract zone IDs from agency nodes
        const zoneIds = agencyNodes.map((node) => node?.zone?.zoneId);

        //Step 7: Find fare rules linked to these zones
        fareRuleList = await this.fareRuleRepository.findAllFareRules({
            where: {
                [Op.or]: [
                    {originZoneId: zoneIds},
                    {destinationZoneId: zoneIds},
                    {containsId: zoneIds},
                ],
            },
            include: [
                {
                    association: "fareAttribute",
                    required: false,
                    include: [
                        {
                            association: "fareCategories",
                            required: false,
                        },
                    ],
                },
            ],
        });

        if (fareRuleList.length === 0) {
            throw new CustomError("No Fare Rule Found", 400);
        }

        return {status: 200, data: {fareRules: fareRuleList}};
    }

    async listFareCategoryMappings(
        pageNumber: number | null
    ): Promise<Record<string, any>> {
        const searchConditions: Record<string, any> = {
            where: {},
            order: [["patronMappingCategoryId", "ASC"]],
        };
        if (pageNumber) {
            searchConditions["limit"] = 10;
            searchConditions["offset"] = (pageNumber - 1) * 10;
        }
        const fareCategoryMappings: PatronMappingAgencyRiderCategoryDto[] =
            await this.patronMappingAgencyRiderCategoryRepository.findPatronMappings(
                searchConditions
            );

        if (fareCategoryMappings.length < 1) {
            throw new CustomError("No Fare Category Mappings Found", 404);
        }

        return {
            status: 200,
            data: {fareCategoryMappings: fareCategoryMappings},
        };
    }

    async getFareCategoryCount(): Promise<any> {
        let fareCategoriesCount: number;

        fareCategoriesCount =
            await this.patronMappingAgencyRiderCategoryRepository.countPatronMappings(
                {}
            );

        return {status: 200, data: {fareCategoriesCount: fareCategoriesCount}};
    }

    async deleteFareCategoryMapping(
        patronMappingCategoryId: number
    ): Promise<Record<string, any>> {
        const deletedCount: number =
            await this.patronMappingAgencyRiderCategoryRepository.deletePatronMapping(
                {
                    where: {patronMappingCategoryId},
                }
            );

        if (deletedCount === 0) {
            throw new CustomError("Patron Fare Category Mapping does not exist", 404);
        }

        return {
            status: 200,
            data: {message: "Fare category mapping deleted successfully"},
        };
    }

    async exportFareCategoryMapping(): Promise<any> {
        try {
            // Get distinct data using GROUP BY at database level
            const fareData =
                await this.fareRiderCategoryRepository.findAllFareRiderCategoriesRaw({
                    attributes: [
                        ["rider_category_id", "riderCategoryId"],
                        [
                            Sequelize.fn("MAX", Sequelize.col("rider_category_description")),
                            "riderCategoryDescription",
                        ],
                    ],
                    include: [
                        {
                            model: FareAttribute,
                            as: "fareAttribute",
                            attributes: [["agency_account_id", "agencyAccountId"]], // only include this
                            required: false, // LEFT OUTER JOIN
                        },
                    ],
                    group: [
                        "FareRiderCategory.rider_category_id",
                        "fareAttribute.agency_account_id",
                    ],
                    raw: true,
                });

            // console.log("Fare Data:", fareData);

            // Transform data for CSV
            const csvData = fareData.map((row) => ({
                "GTFS Rider Category Id": row.riderCategoryId,
                "GTFS Rider Description": row.riderCategoryDescription,
                "Agency Account Id": row["fareAttribute.agencyAccountId"],
            }));

            const json2csv = new Parser({
                fields: [
                    "GTFS Rider Category Id",
                    "GTFS Rider Description",
                    "Agency Account Id"
                ]
            });

            const csv = json2csv.parse(csvData);

            return {
                status: 200,
                data: {
                    message: "Fares exported successfully",
                    file: csv,
                    headers: {
                        'Content-Type': "text/csv",
                        'Content-Disposition': `attachment; filename="fare-category-mapping.csv"`
                    }
                },
            };
        } catch (error: any) {
            return {
                status: 500,
                data: {
                    message: error.message || "Failed to export fare category mapping",
                },
            };
        }
    }

    async importFareCategoryMapping(fileBuffer: Buffer): Promise<any> {
        try {
            const parsedRows = await parseCSV(fileBuffer);

            if (!parsedRows || parsedRows.length === 0) {
                return {
                    status: 400,
                    data: {
                        message: "CSV file is empty or contains no valid data",
                    },
                };
            }

            // Transform into DB format
            const mappingData = parsedRows.map((row) => ({
                riderCategoryId: row["GTFS Rider Category Id"],
                agencyAccountId: row["Agency Account Id"],
                patronFareCategory: row["AZ3 Fare Rider Category"],
            }));

            const missingValues = mappingData.filter(
                (row) =>
                    !row.riderCategoryId ||
                    !row.agencyAccountId ||
                    !row.patronFareCategory
            );

            if (missingValues.length > 0) {
                return {
                    status: 400,
                    data: {
                        message: "Some rows have missing values",
                        rows: missingValues,
                    },
                };
            }

            // Perform batch upsert
            const result =
                await this.patronMappingAgencyRiderCategoryRepository.batchImportPatronMappings(
                    mappingData
                );

            return {
                status: 200,
                data: {
                    message: "Fare category mappings imported successfully",
                    result,
                },
            };
        } catch (error: any) {
            // console.error("Error importing fare category mappings:", error);
            return {
                status: 500,
                data: {
                    message: error.message || "Failed to import fare category mapping",
                },
            };
        }
    }
}
