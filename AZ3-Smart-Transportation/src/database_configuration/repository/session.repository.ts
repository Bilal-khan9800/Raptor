import {Session} from "../pg.db"
import {SessionDto} from "../../util/interface.utility";

export class SessionRepository {
    constructor() {
    }


    async findSessions(whereConditionPaginatedDtod: Record<string, any>): Promise<Array<SessionDto>> {
        const sessionList: Array<Session> = await Session.findAll(whereConditionPaginatedDtod);
        return sessionList.map(session => session.toJSON());
    }

    async findSession(whereCondition: Record<string, any>): Promise<SessionDto | null> {

        const session: Session | null = await Session.findOne(whereCondition);

        return session?.toJSON() as SessionDto ?? null;
    }

    async createSession(sessionToCreate: Record<string, any>, associations: Record<string, any>): Promise<SessionDto> {
        const createdSession: Session | null = await Session.create(sessionToCreate, associations);
        return createdSession?.toJSON() as SessionDto ?? null;
    }

    async deleteSession(destroyCondition: Record<string, any>): Promise<number> {
        return await Session.destroy(destroyCondition);
    }

    async updateSession(values: Record<string, any>, options: Record<string, any>): Promise<any> {
        return await Session.update(values, options as any);
    }
}