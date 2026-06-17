import {CustomError} from "../util/interface.utility";
import {UserInvitationService} from "../service/userInvitation.service";
import {cleanAndValidateUSMobileNumber, isValidFileHeader, parseCSV} from "../util/helper.utility";

export class UserInvitationController {

    private userInvitationService: UserInvitationService;

    constructor() {
        this.userInvitationService = new UserInvitationService();
    }

    async inviteUser(phone: string | undefined, email: string | undefined): Promise<any> {
        const trimmedPhone = phone?.trim();
        if (!trimmedPhone) return {status: 422, data: {message: "Phone required"}};

        const cleanedPhone = cleanAndValidateUSMobileNumber(trimmedPhone);
        if (!cleanedPhone) {
            return {status: 422, data: {message: "Invalid phone"}};
        }

        const trimmedEmail = email?.trim().toLowerCase();
        if (trimmedEmail && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(trimmedEmail)) {
            return {status: 422, data: {message: "Invalid email format"}};
        }

        try {
            return await this.userInvitationService.inviteUser(trimmedEmail, cleanedPhone);
        } catch (error: any) {
            return {
                status: error instanceof CustomError ? error.statusCode : 500,
                data: {message: error.message}
            };
        }
    }

    async batchInviteUsers(usersToInvite: Express.Multer.File): Promise<any> {
        if (!usersToInvite) {
            return {status: 400, data: {message: "No file given for user invite"}};
        }

        const allowedMimeTypes = [
            "text/csv", "text/x-csv", "application/csv", "application/x-csv",
            "text/comma-separated-values", "application/vnd.ms-excel", "text/plain"
        ];

        if (!allowedMimeTypes.includes(usersToInvite.mimetype)) {
            return {status: 422, data: {message: "Unsupported file type"}};
        }

        if (!isValidFileHeader(usersToInvite.buffer, ["phone", "email"])) {
            return {status: 422, data: {message: "Invalid sheet columns"}};
        }

        let parsedUsers: Array<Record<string, any>>;
        try {
            parsedUsers = await parseCSV(usersToInvite.buffer);
        } catch (error: any) {
            return {status: 400, data: {message: "Error parsing CSV file"}};
        }

        const validUsers = [];
        const rejectedUsers = [];

        const seenPhones = new Set<string>();
        const seenEmails = new Set<string>();

        for (const [index, user] of parsedUsers.entries()) {
            const rowNumber = index + 1;
            const phoneRaw = user.phone?.trim();
            const emailRaw = user.email?.trim().toLowerCase();

            if (!phoneRaw) {
                rejectedUsers.push({row: rowNumber, reason: "Phone required"});
                continue;
            }

            const cleanedPhone = cleanAndValidateUSMobileNumber(phoneRaw);
            if (!cleanedPhone) {
                rejectedUsers.push({row: rowNumber, reason: "Invalid phone"});
                continue;
            }

            if (emailRaw && !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(emailRaw)) {
                rejectedUsers.push({row: rowNumber, reason: "Invalid email format"});
                continue;
            }

            if (seenPhones.has(cleanedPhone)) {
                rejectedUsers.push({row: rowNumber, reason: "Duplicate phone"});
                continue;
            }

            if (emailRaw && seenEmails.has(emailRaw)) {
                rejectedUsers.push({row: rowNumber, reason: "Duplicate email"});
                continue;
            }

            seenPhones.add(cleanedPhone);
            if (emailRaw) seenEmails.add(emailRaw);

            validUsers.push({row: rowNumber, email: emailRaw, phone: cleanedPhone});
        }

        try {
            return await this.userInvitationService.batchInviteUsers(validUsers, rejectedUsers);
        } catch (error: any) {
            return {
                status: error instanceof CustomError ? error.statusCode : 500,
                data: {
                    message: error.message || "Error during batch invite",
                }
            };
        }
    }

    async listInvitedUsers(pageNumber: number): Promise<any> {
        try {
            if (!pageNumber || pageNumber < 0) {
                return {status: 422, data: {message: "Invalid page number"}};
            }
            return await this.userInvitationService.listInvitedUsers(pageNumber);
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async getInvitedUserCount(): Promise<any> {
        try {
            return await this.userInvitationService.getInvitedUserCount();
        } catch (error: any) {
            if (error instanceof CustomError) {
                return {status: error.statusCode, data: {message: error.message}};
            }
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteInvitation(invitationId: string): Promise<any> {
        try {
            return await this.userInvitationService.deleteUserInvitation(invitationId);
        } catch (error: any) {
            return {
                status: error instanceof CustomError ? error.statusCode : 500,
                data: {message: error.message}
            };
        }
    }

    // Get the current invitation message template
    async getInvitationMessage(): Promise<any> {
        try {
            return await this.userInvitationService.getInvitationMessage();
        } catch (error: any) {
            return {
                status: error instanceof CustomError ? error.statusCode : 500,
                data: {message: error.message}
            };
        }
    }

    // Update the invitation message template
    async updateInvitationMessage(message: string): Promise<any> {
        if (!message) {
            return {status: 422, data: {message: "Message is required"}};
        }
        try {
            return await this.userInvitationService.updateInvitationMessage(message);
        } catch (error: any) {
            return {
                status: error instanceof CustomError ? error.statusCode : 500,
                data: {message: error.message}
            };
        }
    }
}