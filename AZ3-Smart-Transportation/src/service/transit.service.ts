// import {TransitAccountRepository} from "../database_configuration/repository/transit.repository";
// import {UserRepository} from "../database_configuration/repository/user.repository";
// import {generatePasswordHash} from "../util/helper.utility";
// import {CommercialTransitAccountForm, CustomError, TransitAccountDto, UserDto} from "../util/interface.utility";
//
//
// export class TransitAccountService {
//
//     private transitAccountRepository: TransitAccountRepository;
//     private userRepository: UserRepository;
//
//     constructor() {
//         this.transitAccountRepository = new TransitAccountRepository();
//         this.userRepository = new UserRepository();
//     }
//
//     async listTransitAccounts(pageNumber: number): Promise<any> {
//         const transitAccountList: TransitAccountDto[] = await this.transitAccountRepository.findTransitAccounts({
//             where: {},
//             include:[
//                 {
//                     association: "account",
//                     attributes: ["accountId"]
//                 }
//             ],
//             order: [["transitAccountId", "ASC"]],
//             limit: 10,
//             offset: (pageNumber - 1) * 10
//         });
//
//         if (transitAccountList.length < 1) {
//             throw new CustomError("No TransitAccount Found", 404);
//         }
//
//         return { status: 200, data: { transitAccounts: transitAccountList } };
//     }
//
//     async createTransitAccount(transitAccountFormData: CommercialTransitAccountForm): Promise<void> {
//
//         // Check if account already exist
//         const existingUser: UserDto | null = await this.userRepository.findUser(
//             {
//                 where: {
//                     email: transitAccountFormData.email,
//                 }
//             });
//         if (existingUser) {
//             throw new CustomError("User already exists", 409);
//         } else {
//             await this.transitAccountRepository.createTransitAccount({
//                 companyName: transitAccountFormData.companyName,
//                 businessAddress: transitAccountFormData.businessAddress,
//                 clipperCode: transitAccountFormData.clipperCode,
//                 ratePlanId: transitAccountFormData.ratePlanId,
//                 account: {
//                     users: [
//                         {
//                             email: transitAccountFormData.email,
//                             password: await generatePasswordHash(transitAccountFormData.password ?? ""),
//                             profilePicture: transitAccountFormData.profilePicture,
//                             roleId: 3
//                         }
//                     ]
//                 }
//             }, {
//                 include: [{
//                     association: "account",
//                     include: [{
//                         association: "users"
//                     }]
//                 }],
//                 fields: ["companyName", "businessAddress", "clipperCode", "ratePlanId"]
//             });
//         }
//     }
//
//     async updateTransitAccount(transitAccountId: number, transitAccountFormData: CommercialTransitAccountForm): Promise<void> {
//         const transitAccountToUpdate: TransitAccountDto | null = await this.transitAccountRepository.findTransitAccount({
//             where: {
//                 transitAccountId: transitAccountId
//             }
//         });
//         if (!transitAccountToUpdate) {
//             throw new CustomError("No TransitAccount exists with this id", 404);
//         }
//
//         await this.transitAccountRepository.updateTransitAccount(transitAccountFormData, {
//             transitAccountId: transitAccountId
//         });
//     }
//
//     async getTransitAccountCount(): Promise<Record<string, any>> {
//         let transitAccountsCount: number;
//
//         transitAccountsCount = await this.transitAccountRepository.countTransitAccounts({});
//
//         return { status: 200, data: { transitAccountsCount: Math.ceil(transitAccountsCount) } };
//     }
//
//     async deleteTransitAccountById(transitAccountId: number): Promise<Record<string, any>> {
//         const transitAccountToDelete: TransitAccountDto | null = await this.transitAccountRepository.findTransitAccount({
//             where: {
//                 transitAccountId: transitAccountId
//             }
//         });
//         if (!transitAccountToDelete) {
//             throw new CustomError("No TransitAccount exists with this id", 404);
//         }
//
//         const deletedTransitAccountCount: number = await this.transitAccountRepository.deleteTransitAccount({
//             where: {
//                 transitAccountId: transitAccountId
//             }
//         });
//         if (deletedTransitAccountCount) {
//             return { status: 200, data: { message: "TransitAccount Deleted Successfully" } };
//         } else {
//             throw new CustomError("No TransitAccount exists with this id", 404);
//         }
//     }
// }