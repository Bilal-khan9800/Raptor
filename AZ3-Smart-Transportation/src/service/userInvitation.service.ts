import {UserRepository} from "../database_configuration/repository/user.repository";
import {CustomError, UserInvitationDto} from "../util/interface.utility";
import {Op} from "sequelize";
import {UserInvitationRepository} from "../database_configuration/repository/userInvitation.repository";
import * as fsSync from 'fs/promises';
import * as path from 'path';
import {getSmsMessage} from "../util/helper.utility";
import {PatronAccountRepository} from "../database_configuration/repository/patronAccount.repository";
import {AgencyAccountRepository} from "../database_configuration/repository/agencyAccount.repository";

export class UserInvitationService {

    private userRepository: UserRepository;
    private userInvitationRepository: UserInvitationRepository;
    private patronAccountRepository: PatronAccountRepository;
    private agencyAccountRepository: AgencyAccountRepository;

    constructor() {
        this.userRepository = new UserRepository();
        this.userInvitationRepository = new UserInvitationRepository();
        this.patronAccountRepository = new PatronAccountRepository();
        this.agencyAccountRepository = new AgencyAccountRepository();
    }

    async inviteUser(email: string | undefined, phone: string): Promise<Record<string, any>> {

        if ((await this.userInvitationRepository.findUserInvitations({
            where: {
                [Op.or]: [
                    {...(email && {inviteeEmail: email})},
                    {inviteePhone: phone}
                ]
            }
        })).length) {
            throw new CustomError("Invite already sent to the email/phone ", 409)
        }

        if ((await this.patronAccountRepository.findPatronAccount({
            where: {
                phoneNumber: phone
            }
        }))) {
            throw new CustomError("User already exists for this mobile number", 409)
        }

        if ((await this.agencyAccountRepository.findAgencyAccount({
            where: {
                phoneNumber: phone
            }
        }))) {
            throw new CustomError("An agency is using this number", 409)
        }

        if (email && (await this.userRepository.findUser({
                where: {
                    email,
                },
                attributes: ["email"],
            }
        ))) {
            throw new CustomError("User already exists for this email", 409)
        }


        await this.userInvitationRepository.createUserInvitation({
            ...(email && {inviteeEmail: email}),
            inviteePhone: phone
        }, {});

        return {
            status: 200,
            data: {message: "user invited successfully."}
        };
    }

    async batchInviteUsers(
        usersToInvite: Array<{ row: number; email?: string; phone: string }>,
        rejectedUsers: Array<{ row: number; reason: string }>
    ): Promise<Record<string, any>> {
        const finalValidUsers = [];

        for (const user of usersToInvite) {
            const {email, phone, row} = user;

            // Check if already invited
            const existingInvites = await this.userInvitationRepository.findUserInvitations({
                where: {
                    [Op.or]: [
                        ...(email ? [{inviteeEmail: email}] : []),
                        {inviteePhone: phone}
                    ]
                }
            });

            if (existingInvites.length > 0) {
                rejectedUsers.push({row, reason: "Already invited"});
                continue;
            }

            if ((await this.patronAccountRepository.findPatronAccount({
                where: {
                    phoneNumber: phone
                }
            }))) {
                rejectedUsers.push({row, reason: "A patron already exists for this phone"});
                continue;
            }

            if ((await this.agencyAccountRepository.findAgencyAccount({
                where: {
                    phoneNumber: phone
                }
            }))) {
                rejectedUsers.push({row, reason: "An agency is using this number"});
                continue;
            }

            // Check if user already exists
            if (email) {
                const existingUser = await this.userRepository.findUser({
                    where: {email},
                    attributes: ["email"]
                });

                if (existingUser) {
                    rejectedUsers.push({row, reason: "User already exists"});
                    continue;
                }
            }

            finalValidUsers.push(user);
        }

        if (finalValidUsers.length > 0) {
            await this.userInvitationRepository.batchImportUserInvitations(finalValidUsers);
        }

        return {
            status: 200,
            data: {
                message: "Users batch invited successfully.",
                invitedCount: finalValidUsers.length,
                rejectedCount: rejectedUsers.length,
                rejected: rejectedUsers
            }
        };
    }

    async getInvitedUserCount(): Promise<Record<string, any>> {
        const invitedUserCount: number = await this.userInvitationRepository.countUserInvitations({});
        return {status: 200, data: {invitedUserCount}};
    }

    async deleteUserInvitation(invitationId: string): Promise<Record<string, any>> {
        const deletedCount = await this.userInvitationRepository.deleteUserInvitation(invitationId);
        if (!deletedCount) {
            throw new CustomError("Invitation not found", 404);
        }
        return {status: 200, data: {message: "Invitation deleted successfully"}};
    }

    async listInvitedUsers(pageNumber: number): Promise<any> {
        const invitedUsersList: Array<UserInvitationDto> = await this.userInvitationRepository.findUserInvitations({
            order: [["invitationId", "ASC"]],
            limit: 10,
            offset: (pageNumber - 1) * 10,
        });

        if (invitedUsersList.length < 1) {
            throw new CustomError("No user invited", 404);
        }

        return {status: 200, data: {invitedUsers: invitedUsersList}};
    }

    // Get the current invitation message template from globalConfig.json
    async getInvitationMessage(): Promise<Record<string, any>> {
        try {
            const invitationMessage = await getSmsMessage();
            return {status: 200, data: {invitationMessage}};
        } catch (error: any) {
            throw new CustomError(error.message, 500);
        }
    }

    // Update the invitation message template in globalConfig.json
    async updateInvitationMessage(message: string): Promise<Record<string, any>> {
        try {
            const filePath: string = path.resolve(__dirname, "..", "util", "globalConfig.json");

            let globalConfig: Record<string, any> = JSON.parse(await fsSync.readFile(filePath, "utf8"));
            globalConfig.invitationMessage = message;
            await fsSync.writeFile(filePath, JSON.stringify(globalConfig, null, 2), "utf8");

            return {
                status: 201,
                data: {message: "Message updated successfully"}
            };
        } catch (error: any) {
            throw new CustomError(error.message, 500);
        }
    }
}