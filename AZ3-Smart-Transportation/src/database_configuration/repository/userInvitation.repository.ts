import {sequelize, UserInvitation} from "../pg.db"
import {UserInvitationDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class UserInvitationRepository {
    constructor() {
    }

    async createUserInvitation(userInvitationToCreate: Record<string, any>, associations: Record<string, any>): Promise<UserInvitationDto> {
        const createdUserInvitation: UserInvitation | null = await UserInvitation.create(userInvitationToCreate, associations);
        return createdUserInvitation as unknown as UserInvitationDto;
    }

    async findUserInvitations(whereConditionPaginated: Record<string, any>, options: Record<string, any> = {}): Promise<UserInvitationDto[]> {
        const userInvitationList: UserInvitation[] = await UserInvitation.findAll({...whereConditionPaginated, ...options});
        return userInvitationList.map(userInvitation => userInvitation.toJSON());
    }

    //
    // async findUserInvitationByPK(userInvitationId: number, attributes: Array<string> = [], associations: Record<string, any> = []): Promise<UserInvitationDto | null> {
    //     if (attributes.length > 0) {
    //         const userInvitation: UserInvitation | null = await UserInvitation.findByPk(userInvitationId, {
    //             attributes: attributes,
    //             include: associations
    //         });
    //         return userInvitation?.toJSON() as UserInvitationDto ?? null;
    //     }
    //     const userInvitation: UserInvitation | null = await UserInvitation.findByPk(userInvitationId);
    //     return userInvitation?.toJSON() as UserInvitationDto ?? null;
    // }
    //
    async updateUserInvitation(userInvitationToUpdate: Record<string, any>, whereCondition: Record<string, any>, options: Record<string, any> = {}, transaction: Transaction | null = null): Promise<void> {
        await UserInvitation.update(userInvitationToUpdate, {where: whereCondition, ...options, ...(transaction && {transaction: transaction})});
    }

    async countUserInvitations(whereCondition: Record<string, any>): Promise<number> {
        return await UserInvitation.count(whereCondition);
    }

    //
    async deleteUserInvitation(invitationId: string): Promise<number> {
        return await UserInvitation.destroy({where: {invitationId}});
    }

    //
    // async findDistinctGroupByDtod(distinctGroupByConditionDtod: Record<string, any>): Promise<Array<UserInvitationDto>> {
    //     const distinctList: Array<UserInvitation> = await UserInvitation.findAll(distinctGroupByConditionDtod);
    //     return distinctList.map(distinctUserInvitation => distinctUserInvitation.toJSON());
    // }
    //
    async batchImportUserInvitations(userInvitations: Array<Record<string, any>>): Promise<
        // Map<string, Record<string, any>>
        void
    > {
        // if (!userInvitations?.length) {
        //     return new Map();
        // }
        const transaction = await sequelize.transaction();

        try {
            // Perform bulk insertion and return inserted rows
            // const insertedNodes: Array<any> =
            await UserInvitation.bulkCreate(userInvitations.map(user => ({
                inviteePhone: user.phone,
                inviteeEmail: user.email
            })), {
                transaction,
                // returning: ["id", "userInvitationId"]
            });

            await transaction.commit();
            // return new Map(
            //     insertedNodes.map(createdNode => [
            //         createdNode.userInvitationId,
            //         {
            //             id: createdNode.id,
            //         }
            //     ])
            // );
        } catch (error) {
            await transaction.rollback();
            throw error;
        }
    }

    //
    // async batchUpsertUserInvitations(
    //     userInvitationBatchData: Array<Record<string, any>>, isUpsert: boolean = false,
    //     conflictAttributes: string[] = [], updateAttributes: string[] = [],
    //     returnAttributes: string[] = [],
    //     fields: string[] = [],
    //     transaction: Transaction | null = null,
    // ): Promise<Map<string, Record<string, any>>> {
    //     if (!userInvitationBatchData.length) return new Map();
    //
    //     let createdNodes: Array<any> = [];
    //
    //     if (isUpsert) {
    //         if (conflictAttributes.length === 0 || updateAttributes.length === 0) {
    //             throw new Error("conflictAttributes must be specified for upsert.");
    //         }
    //         createdNodes = await UserInvitation.bulkCreate(userInvitationBatchData, {
    //             ...(transaction ? {transaction} : {}),
    //             ...(fields.length ? {fields} : {}),
    //             updateOnDuplicate: updateAttributes,
    //             conflictAttributes: conflictAttributes,
    //             returning: returnAttributes.length ? returnAttributes : true
    //         });
    //     } else {
    //         // Perform bulk create with duplicate ignoring
    //         createdNodes = await UserInvitation.bulkCreate(userInvitationBatchData, {
    //             ...(transaction ? {transaction} : {}),
    //             ignoreDuplicates: true,
    //             conflictAttributes: conflictAttributes,
    //             returning: returnAttributes.length ? returnAttributes : true
    //         });
    //     }
    //
    //     return new Map(
    //         createdNodes.map(createdNode => [
    //             createdNode.userInvitationId,
    //             {
    //                 id: createdNode.id,
    //             }
    //         ])
    //     );
    // }
}