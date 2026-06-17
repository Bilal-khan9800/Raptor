import {Otp} from "../pg.db";
import {OtpDto} from "../../util/interface.utility";
import {DateTime} from "luxon";
import {Transaction} from "sequelize";

export class OtpRepository {

    async upsertOtpSentAt(userId: number, transaction: Transaction | null = null): Promise<OtpDto> {
        const [otp] = await Otp.upsert({
            userId,
            sentAt: DateTime.now().toUTC().toISO(),
            otpType: "MOBILE",
        }, {
            conflictFields: ["user_id"],
            fields: ["sentAt", "otpType", "userId"],
            ...(transaction && {transaction}),
        });

        return otp?.toJSON() as OtpDto;
    }

    async findOtp(whereCondition: Record<string, any>, options: Record<string, any> = {}): Promise<OtpDto | null> {
        const otp = await Otp.findOne({...whereCondition, ...options});
        return otp?.toJSON() as OtpDto ?? null;
    }

    async findOtps(whereCondition: Record<string, any>, options: Record<string, any> = {}): Promise<OtpDto[]> {
        const otpList = await Otp.findAll({...whereCondition, ...options});
        return otpList.map(otp => otp.toJSON());
    }

    async countOtps(whereCondition: Record<string, any>): Promise<number> {
        return await Otp.count(whereCondition);
    }

    async deleteOtp(otpId: number): Promise<number> {
        return await Otp.destroy({where: {otpId}});
    }

    async deleteOtpByUserId(userId: number): Promise<number> {
        return await Otp.destroy({where: {userId}});
    }
}
