import {SessionRepository} from "../database_configuration/repository/session.repository";
import {Op} from "sequelize";
import {CustomError, SessionDto} from "../util/interface.utility";

export class SessionService {

    private sessionRepository: SessionRepository;

    constructor() {
        this.sessionRepository = new SessionRepository();
    }

    // This is to create a new token (session) against user. It is usually called by other login module.
    async createSession(sessionToCreate: Record<string, any>, associations: Record<string, any>): Promise<void> {
        await this.sessionRepository.createSession(sessionToCreate, associations);
    }

    // This end points is called when ever user is logged in or logged out.
    // This is not for a particular user but it is actually a trigger for sessions table.
    // As every token in sessions table has an expiry time stamp so we check if any timestamp has time before current time simply remove it.
    async destroyExpiredSessions(): Promise<void> {
        const destroyCondition: Record<string, any> = {
            where: {
                sessionExpireTimestamp: {
                    [Op.lt]: new Date()
                }
            }
        };

        await this.sessionRepository.deleteSession(destroyCondition);
    }

    // Takes a string (token) as input and returns role of user.
    async getRoleByToken(sessionToken?: string): Promise<Record<string, any>> {
        // console.log("start")
        const session: SessionDto | null = await this.sessionRepository.findSession({
            where: {
                sessionToken: sessionToken
            },
            include: [{
                association: "user",
                include: [{
                    association: "role"
                }]
            }]
        });
        // If token not found or user does not have a role (which is highly impossible)
        if (session && session.user?.role) {
            return {status: 200, data: {currentRole: session?.user?.role?.roleType.trim()}};
        }
        throw new CustomError("Session not found", 401);
    }

    // Checks if token exists in sessions table.
    async isAuthenticated(sessionToken?: string): Promise<Record<string, any>> {
        const session: SessionDto | null = await this.sessionRepository.findSession({
            where: {
                sessionToken: sessionToken
            }
        });
        if (session) {
            return {status: 200, data: {isAuthenticated: true}};
        }
        return {status: 403, data: {isAuthenticated: false}};
    }

    // Not using it. Don't remember why this method exists. Will have to check later.
    async getEmailByToken(sessionToken: string): Promise<Record<string, any>> {
        const session: SessionDto | null = await this.sessionRepository.findSession({
            where: {
                sessionToken: sessionToken
            },
            include: [{
                association: "user"
            }]
        });
        if (session) {
            return {status: 200, data: {email: session?.user?.email.trim()}};
        }
        throw new CustomError("Session not found", 401);
    }

    async updateApnTokenBySessionToken(sessionToken: string, apnToken: string): Promise<void> {
        await this.sessionRepository.updateSession({apnToken}, {where: {sessionToken}});
    }
}