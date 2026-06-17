import {NextFunction, Request, Response} from "express";
import {SessionService} from "../service/session.service";
import {CustomError, SessionDto} from "../util/interface.utility";
import {SessionRepository} from "../database_configuration/repository/session.repository";

// req.headers.cookies
// req.cookies.sessionToken

export class AuthMiddleware {
    static async ensureAuthenticated(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            req.headers.cookie = (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? ""
            if (!req.headers.cookie) {
                res.status(403).json({message: "Access denied"});
            } else {
                const sessionRepository = new SessionRepository();
                const session: SessionDto | null = await sessionRepository.findSession({
                    "where": {
                        sessionToken: req.headers.cookie
                        // (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? ""
                    }
                });
                if (session) {
                    const apnToken = (req.headers['devicetoken'] as string) || (req.headers['apntoken'] as string);
                    if (apnToken) {
                        await sessionRepository.updateSession({apnToken: apnToken}, {where: {sessionToken: session.sessionToken}});
                    }
                    next()
                } else {
                    res.status(403).json({message: "Access denied"});
                }
            }
        } catch (error: any) {
            if (error instanceof CustomError) {
                res.status(error.statusCode).json({message: error.message});
            }
            res.status(500).json({message: error.message});
        }
    }

    static async ensureSuperAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            req.headers.cookie = (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? ""
            const roleType: Record<string, any> = await new SessionService().getRoleByToken((req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string);
            if (["SuperAdmin"].includes(roleType.data.currentRole)) {
                next();
            } else {
                res.status(403).json({message: "Only Super Admin can perform this operation"});
            }
        } catch (error: any) {
            if (error instanceof CustomError) {
                res.status(error.statusCode).json({message: error.message});
            }
            res.status(500).json({message: error.message});
        }
    };

    static async ensureAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            req.headers.cookie = (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? ""
            const roleType: Record<string, any> = await new SessionService().getRoleByToken(
                req.headers.cookie
                // (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string
            );
            if (["Admin"].includes(roleType.data.currentRole)) {
                next();
            } else {
                res.status(403).json({message: "Only an admin can perform this operation"});
            }
        } catch (error: any) {
            if (error instanceof CustomError) {
                res.status(error.statusCode).json({message: error.message});
            }
            res.status(500).json({message: error.message});
        }
    };

    static async ensureAnyAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            req.headers.cookie = (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? ""
            const roleType: Record<string, any> = await new SessionService().getRoleByToken(
                req.headers.cookie
                // (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string
            );
            if (["Admin", "SuperAdmin"].includes(roleType.data.currentRole)) {
                next();
            } else {
                res.status(403).json({message: "Only an super admin / admin can perform this operation"});
            }
        } catch (error: any) {
            if (error instanceof CustomError) {
                res.status(error.statusCode).json({message: error.message});
            }
            res.status(500).json({message: error.message});
        }
    };

    static async ensureRoleIsPatron(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            req.headers.cookie = (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? ""

            const roleType: Record<string, any> = await new SessionService().getRoleByToken(
                req.headers.cookie
                // (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? "" as string
            );
            if (["Patron", "PatronAdmin"].includes(roleType.data.currentRole)) {
                next();
            } else {
                res.status(403).json({message: "Only Patrons are authorized"});
            }
        } catch (error: any) {
            if (error instanceof CustomError) {
                res.status(error.statusCode).json({message: error.message});
            }
            res.status(500).json({message: error.message});
        }
    };

    static async ensurePatronOrAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            req.headers.cookie = (req.headers.cookie ?? "").split("=").at(-1)?.trim() ?? ""

            const roleType: Record<string, any> = await new SessionService().getRoleByToken(
                req.headers.cookie
            );

            if (["Patron", "PatronAdmin", "Admin", "SuperAdmin"].includes(roleType.data.currentRole)) {
                next();
            } else {
                res.status(403).json({message: "Only patrons and admins are authorized"});
            }
        } catch (error: any) {
            if (error instanceof CustomError) {
                res.status(error.statusCode).json({message: error.message});
            }
            res.status(500).json({message: error.message});
        }
    };
}