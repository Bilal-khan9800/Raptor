import {SystemNodeDto} from "../interface.utility";
import {SystemNodeRepository} from "../../database_configuration/repository/systemNode.repository";
import {literal} from "sequelize";

async function restoreOutOfServiceSystemNodes(): Promise<void> {

    const systemNodeRepository: SystemNodeRepository = new SystemNodeRepository();

    let systemNodeIds: string[] = (
        await systemNodeRepository.findSystemNodes({
            where: literal(`
                "SystemNode"."service_cut_off_end" IS NOT NULL AND 
                "SystemNode"."service_cut_off_start" IS NOT NULL AND 
                (NOW() at TIME ZONE 'America/Los_Angeles')::date > "SystemNode"."service_cut_off_end"
                `),
            attributes: ["systemNodeId"]
        })
    ).map((systemNode: SystemNodeDto) => systemNode.systemNodeId);

    if (systemNodeIds.length) {
        // await Promise.all(systemNodeIds.map(async (systemNodeId: string)=>{
        await systemNodeRepository.updateSystemNode({
            serviceCutOffStart: null,
            serviceCutOffEnd: null
        }, {
            systemNodeId: systemNodeIds
        });
    }
    // }));

}

(async () => {
    try {
        await restoreOutOfServiceSystemNodes();
        process.exit(0);
    } catch (error: any) {
        console.log(error);
        process.exit(1);
    }
})();
