import {PaymentInformation} from "../pg.db";
import {PaymentInformationDto} from "../../util/interface.utility";

export class PaymentInformationRepository {
    async createPaymentInformation(
        patronAccountId: number,
        paymentData: Omit<PaymentInformationDto, "paymentInformationId" | "patronAccountId" | "createdAt" | "updatedAt">
    ): Promise<PaymentInformationDto> {
        const created = await PaymentInformation.create({
            patronAccountId,
            ...paymentData,
        });
        return created.toJSON() as PaymentInformationDto;
    }

    async upsertPaymentInformation(
        patronAccountId: number,
        paymentData: Omit<PaymentInformationDto, "paymentInformationId" | "patronAccountId" | "createdAt" | "updatedAt">
    ): Promise<PaymentInformationDto> {
        const existing = await PaymentInformation.findOne({
            where: {patronAccountId},
        });

        if (existing) {
            await existing.update(paymentData);
            return existing.toJSON() as PaymentInformationDto;
        }

        return await this.createPaymentInformation(patronAccountId, paymentData);
    }

    async findByPatronAccountId(patronAccountId: number): Promise<PaymentInformationDto | null> {
        const paymentInfo = await PaymentInformation.findOne({
            where: {patronAccountId},
        });
        return paymentInfo ? (paymentInfo.toJSON() as PaymentInformationDto) : null;
    }

    async updatePaymentInformation(
        patronAccountId: number,
        paymentData: Partial<Omit<PaymentInformationDto, "paymentInformationId" | "patronAccountId" | "createdAt" | "updatedAt">>
    ): Promise<PaymentInformationDto | null> {
        const existing = await PaymentInformation.findOne({
            where: {patronAccountId},
        });

        if (!existing) {
            return null;
        }

        await existing.update(paymentData);
        return existing.toJSON() as PaymentInformationDto;
    }
}
