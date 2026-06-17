import {PaymentInformationRepository} from "../database_configuration/repository/paymentInformation.repository";
import {CustomError, PaymentInformationDto, PaymentInformationForm} from "../util/interface.utility";

export class PaymentInformationService {
    private paymentInformationRepository: PaymentInformationRepository;

    constructor() {
        this.paymentInformationRepository = new PaymentInformationRepository();
    }

    static isPaymentInformationComplete(payment?: PaymentInformationForm): boolean {
        if (!payment) {
            return false;
        }
        return !!(
            payment.creditCardNumber?.trim() &&
            payment.expiryDate?.trim() &&
            payment.cvv?.trim() &&
            payment.nameOnCard?.trim() &&
            payment.billingAddress?.trim()
        );
    }

    static toPaymentData(payment: PaymentInformationForm): Omit<PaymentInformationDto, "paymentInformationId" | "patronAccountId" | "createdAt" | "updatedAt"> {
        return {
            creditCardNumber: payment.creditCardNumber!.trim(),
            expiryDate: payment.expiryDate!.trim(),
            cvv: payment.cvv!.trim(),
            nameOnCard: payment.nameOnCard!.trim(),
            billingAddress: payment.billingAddress!.trim(),
        };
    }

    async savePaymentInformation(patronAccountId: number, payment: PaymentInformationForm): Promise<PaymentInformationDto> {
        if (!PaymentInformationService.isPaymentInformationComplete(payment)) {
            throw new CustomError("All payment fields are required", 400);
        }

        return await this.paymentInformationRepository.upsertPaymentInformation(
            patronAccountId,
            PaymentInformationService.toPaymentData(payment)
        );
    }

    async getPaymentInformation(patronAccountId: number): Promise<PaymentInformationDto | null> {
        return await this.paymentInformationRepository.findByPatronAccountId(patronAccountId);
    }

    async updatePaymentInformation(patronAccountId: number, payment: PaymentInformationForm): Promise<PaymentInformationDto> {
        if (!PaymentInformationService.isPaymentInformationComplete(payment)) {
            throw new CustomError("All payment fields are required", 400);
        }

        const updated = await this.paymentInformationRepository.updatePaymentInformation(
            patronAccountId,
            PaymentInformationService.toPaymentData(payment)
        );

        if (!updated) {
            return await this.paymentInformationRepository.createPaymentInformation(
                patronAccountId,
                PaymentInformationService.toPaymentData(payment)
            );
        }

        return updated;
    }
}
