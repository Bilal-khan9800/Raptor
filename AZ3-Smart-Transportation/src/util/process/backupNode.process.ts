import {AgencyAccountDto, AgencyNodeDto, NodeTemplateDto, SystemNodeDto, UserDto} from "../interface.utility";
import {SystemNodeRepository} from "../../database_configuration/repository/systemNode.repository";
import {AgencyAccountRepository} from "../../database_configuration/repository/agencyAccount.repository";
import path from "path";
import fs from "fs";
import {UserRepository} from "../../database_configuration/repository/user.repository";
import {generatePasswordHash} from "../helper.utility";
import {NodeTemplateRepository} from "../../database_configuration/repository/nodeTemplate.repository";
import {AgencyNodeRepository} from "../../database_configuration/repository/agencyNode.repository";

async function backupNodes(): Promise<void> {
    process.send!("status:Starting to update (system/agency) nodes");

    const userRepository: UserRepository = new UserRepository();
    const agencyNodeRepository = new AgencyNodeRepository();
    const agencyAccountRepository = new AgencyAccountRepository();
    const systemNodeRepository = new SystemNodeRepository();
    const nodeTemplateRepository = new NodeTemplateRepository();

    const opTypeMeta: Record<string, any> = JSON.parse(process.argv[2]);

    try {
        if (opTypeMeta.opType === "backup") {
            const systemNodes: Array<SystemNodeDto> = await systemNodeRepository.findSystemNodes({
                include: [
                    {
                        association: "childAgencyNodes",
                        attributes: [
                            "id",
                            "agencyNodeId",
                            "agencyNodeName",
                            "description",
                            "latitude",
                            "longitude",
                            "agencyNodeType",
                            "agencyAccountId",
                            "agencyParentNodeId",
                            "nodeTemplateId"
                        ],
                        required: false,
                        where: {
                            agencyParentNodeId: null
                        },
                        include: [
                            {
                                association: "childAgencyNodes",
                                attributes: [
                                    "id",
                                    "agencyNodeId",
                                    "agencyNodeName",
                                    "description",
                                    "latitude",
                                    "longitude",
                                    "agencyNodeType",
                                    "agencyAccountId",
                                    "agencyParentNodeId",
                                    "nodeTemplateId"
                                ]
                            }
                        ]
                    }
                ]
            });

            const agencyAccounts: Array<AgencyAccountDto> = await agencyAccountRepository.findAgencyAccounts({
                attributes: [
                    "agencyAccountId",
                    "agencyName",
                    // "timeZone",
                    "phoneNumber",
                    "agencyLogo",
                    "isGtfs"
                ],
                include: [
                    {
                        association: "account",
                        include: [
                            {
                                association: "users",
                                attributes: ["email", "accountId", "roleId"],
                                where: {
                                    roleId: 3
                                }
                            }
                        ]
                    }
                ]
            });

            const users: Array<UserDto> = await userRepository.findUsers({
                attributes: ["email", "userId", "accountId", "roleId"],
                where: {
                    roleId: 1
                }
            });

            const nodeTemplates: Array<NodeTemplateDto> = await nodeTemplateRepository.findNodeTemplates({});

            const LOG_DIR = path.join(__dirname, '..', 'logs', 'backupLogs');
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const logFileName = path.join(LOG_DIR, `backupNode-${timestamp}.json`);

            // Write file synchronously to ensure completion before exit
            const data = JSON.stringify({systemNodes, agencyAccounts, users, nodeTemplates}, null, 2);
            fs.writeFileSync(logFileName, data);

        } else {
            const nodeBackupData: Record<string, any> = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tempFiles', `nodeBackup.json`)).toString('utf-8'));
            await Promise.all(nodeBackupData.users.map(async (user: UserDto) => {
                await userRepository.upsertUser({
                    email: user.email,
                    roleId: user.roleId,
                    password: await generatePasswordHash("AZ3@Demo")
                })
            }));

            await Promise.all(nodeBackupData.agencyAccounts.map(async (agencyAccount: AgencyAccountDto) => {

                    const agency: AgencyAccountDto | null = await agencyAccountRepository.findAgencyAccount({
                            where: {
                                agencyAccountId: agencyAccount.agencyAccountId
                            },
                            include: [
                                {
                                    association: "account"
                                }
                            ]
                        }
                    );

                    if (!agency) {
                        await agencyAccountRepository.createAgencyAccount(
                            {
                                agencyAccountId: agencyAccount.agencyAccountId,
                                agencyName: agencyAccount.agencyName,
                                timeZone: agencyAccount.account?.timeZone ?? "",
                                phoneNumber: agencyAccount.phoneNumber,
                                lastUpdatedDate: "1970-01-01T00:00:00.000Z",
                                agencyLogo: agencyAccount.agencyLogo ?? null,
                                isGtfs: agencyAccount.isGtfs,
                                account: {
                                    users: [
                                        {
                                            email: agencyAccount.account?.users![0].email, //"az3@az3tech.com",
                                            password: await generatePasswordHash(agencyAccount.agencyAccountId.concat("@123")), //await generatePasswordHash("AZ3@Demo"),
                                            roleId: 3
                                        }
                                    ]
                                }
                            },
                            {
                                include: [
                                    {
                                        association: "account",
                                        include: [
                                            {
                                                association: "users",
                                            }
                                        ]
                                    }
                                ]
                            }
                        );
                    }
                }
            ))


            await systemNodeRepository.batchUpsertSystemNodes(
                nodeBackupData.systemNodes.map((systemNode: SystemNodeDto) => ({
                    systemNodeId: systemNode.systemNodeId,
                    latitude: systemNode.latitude,
                    longitude: systemNode.longitude
                }))
            );

            await nodeTemplateRepository.batchUpsertNodeTemplates(
                nodeBackupData.nodeTemplates.map((nodeTemplate: NodeTemplateDto) => ({
                    nodeTemplateId: nodeTemplate.nodeTemplateId,
                    description: nodeTemplate.description,
                    riderTransitTime: nodeTemplate.riderTransitTime,
                    driverTransitTime: nodeTemplate.driverTransitTime,
                    priority: nodeTemplate.priority
                }))
            );

            await Promise.all(nodeBackupData.systemNodes.map(async (systemNode: SystemNodeDto) => {
                if (systemNode.childAgencyNodes) {
                    await Promise.all(systemNode.childAgencyNodes.map(async (childAgencyNode: AgencyNodeDto) => {
                        await agencyNodeRepository.createAgencyNode(
                            {
                                agencyNodeId: childAgencyNode.agencyNodeId,
                                agencyNodeName: childAgencyNode.agencyNodeName,
                                description: childAgencyNode.description,
                                latitude: childAgencyNode.latitude,
                                longitude: childAgencyNode.longitude,
                                agencyNodeType: childAgencyNode.agencyNodeType,
                                agencyAccountId: childAgencyNode.agencyAccountId,
                                agencyParentNodeId: childAgencyNode.agencyParentNodeId,
                                systemParentNodeId: systemNode.systemNodeId,
                                nodeTemplateId: childAgencyNode.nodeTemplateId ?? null,
                                childAgencyNodes: childAgencyNode.childAgencyNodes?.map(innerChildAgencyNode => ({
                                    agencyNodeId: innerChildAgencyNode.agencyNodeId,
                                    agencyNodeName: innerChildAgencyNode.agencyNodeName,
                                    description: innerChildAgencyNode.description,
                                    latitude: innerChildAgencyNode.latitude,
                                    longitude: innerChildAgencyNode.longitude,
                                    agencyNodeType: innerChildAgencyNode.agencyNodeType,
                                    agencyAccountId: innerChildAgencyNode.agencyAccountId,
                                    systemParentNodeId: systemNode.systemNodeId,
                                    nodeTemplateId: innerChildAgencyNode.nodeTemplateId ?? null,

                                })) ?? []
                            },
                            {
                                include: [
                                    {
                                        association: "childAgencyNodes"
                                    }
                                ]
                            }
                        );
                    }));
                }
            }));

            fs.writeFileSync(path.join(__dirname, '..', 'tempFiles', `nodeBackup.json`), "")

        }
    } catch
        (error: any) {
        process.send!(`status:Error-${error.message}`);
        console.log("catch 1", error);
        throw error;
    }
}

(async () => {
    try {
        await backupNodes();
        process.exit(0)

    } catch (error: any) {
        console.log("catch 3", error);
        process.send!(`status:Error-${error.message}`);
        process.exit(1)
    }
})();
