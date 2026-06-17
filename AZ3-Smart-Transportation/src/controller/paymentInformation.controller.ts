import {PaymentInformationService} from "../service/paymentInformation.service";
import {CustomError, PaymentInformationForm, SessionDto} from "../util/interface.utility";
import {SessionRepository} from "../database_configuration/repository/session.repository";

export class PaymentInformationController {
    private paymentInformationService: PaymentInformationService;
    private sessionRepository: SessionRepository;

    constructor() {
        this.paymentInformationService = new PaymentInformationService();
        this.sessionRepository = new SessionRepository();
    }

    private async resolvePatronAccountId(sessionToken: string): Promise<number> {
        const userSession: SessionDto | null = await this.sessionRepository.findSession({
            where: {sessionToken},
            attributes: [],
            include: {
                association: "user",
                attributes: ["userId"],
                include: {
                    association: "account",
                    attributes: ["patronAccountId"],
                },
            },
        });

        const patronAccountId = userSession?.user?.account?.patronAccountId ?? null;
        if (!patronAccountId) {
            throw new CustomError("Invalid user or user not found", 403);
        }

        return patronAccountId;
    }

    async getPaymentInformation(sessionToken: string): Promise<Record<string, any>> {
        try {
            const patronAccountId = await this.resolvePatronAccountId(sessionToken);
            const paymentInfo = await this.paymentInformationService.getPaymentInformation(patronAccountId);
            return {status: 200, data: paymentInfo};
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async savePaymentInformation(sessionToken: string, paymentData: PaymentInformationForm): Promise<Record<string, any>> {
        try {
            const patronAccountId = await this.resolvePatronAccountId(sessionToken);
            const saved = await this.paymentInformationService.savePaymentInformation(patronAccountId, paymentData);
            return {status: 200, data: saved};
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async updatePaymentInformation(sessionToken: string, paymentData: PaymentInformationForm): Promise<Record<string, any>> {
        try {
            const patronAccountId = await this.resolvePatronAccountId(sessionToken);
            const updated = await this.paymentInformationService.updatePaymentInformation(patronAccountId, paymentData);
            return {status: 200, data: updated};
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }
}
