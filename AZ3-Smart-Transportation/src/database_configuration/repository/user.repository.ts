import {User} from "../pg.db"
import {UserDto} from "../../util/interface.utility";
import {Transaction} from "sequelize";

export class UserRepository {


    constructor() {
    }

    async findUsers(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<UserDto>> {
        const userList: Array<User> = await User.findAll(whereConditionPaginatedDtod);
        return userList.map((user: User) => user.toJSON());
    }

    async findUser(whereCondition: Record<string, any>): Promise<UserDto | null> {

        const user: User | null = await User.findOne(whereCondition);

        return user?.toJSON() as UserDto ?? null;
    }

    async createUser(userToCreate: Record<string, any>, associations: Record<string, any>): Promise<UserDto> {
        const createdUser: User | null = await User.create(userToCreate, associations);
        return createdUser?.toJSON() as UserDto ?? null;
    }

    async upsertUser(
        userToCreateUpdate: Record<string, any>,
        associations: Record<string, any> = {},
        transaction: Transaction | null = null
    ): Promise<UserDto> {
        const [createdUser] = await User.upsert(
            userToCreateUpdate,
            {
                ...associations,  // Include associations properly
                ...(transaction ? {transaction} : {}), // Conditionally add transaction
            }
        );

        return createdUser?.toJSON() as UserDto;
    }


    async updateUser(userToUpdate: Record<string, any>, whereCondition: Record<string, any>, transaction: Transaction | null = null): Promise<void> {
        await User.update(userToUpdate, {
            where: whereCondition,
            ...(transaction ? {transaction} : {})
        });
    }

    async deleteUser(destroyCondition: Record<string, any>): Promise<number> {
        return await User.destroy(destroyCondition)
    }

    async batchImportUsers(userBatchData: Array<Record<string, any>>, options: Record<any, any>): Promise<void> {
        await User.bulkCreate(userBatchData, options);
    }

    async countUsers(whereCondition: Record<string, any>): Promise<number> {
        return await User.count(whereCondition);
    }
}