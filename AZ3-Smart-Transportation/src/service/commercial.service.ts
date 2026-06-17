// import {CommercialAccountRepository} from "../database_configuration/repository/commercial.repository";
// import {UserRepository} from "../database_configuration/repository/user.repository";
// import {generatePasswordHash} from "../util/helper.utility";
// import {CommercialAccountDto, CommercialTransitAccountForm, CustomError, UserDto} from "../util/interface.utility";
//
//
// export class CommercialAccountService {
//
//     private commercialAccountRepository: CommercialAccountRepository;
//     private userRepository: UserRepository;
//
//
//     constructor() {
//         this.commercialAccountRepository = new CommercialAccountRepository();
//         this.userRepository = new UserRepository();
//     }
//
//     async listCommercialAccounts(pageNumber: number): Promise<any> {
//         const commercialAccountList: CommercialAccountDto[] = await this.commercialAccountRepository.findCommercialAccounts({
//             where: {},
//             include:[
//                 {
//                     association: "account",
//                     attributes: ["accountId"]
//                 }
//             ],
//             order: [["commercialAccountId", "ASC"]],
//             limit: 10,
//             offset: (pageNumber - 1) * 10
//         });
//
//         if (commercialAccountList.length < 1) {
//             throw new CustomError("No CommercialAccount Found", 404);
//         }
//
//         return { status: 200, data: { commercialAccounts: commercialAccountList } };
//     }
//
//     async createCommercialAccount(commercialAccountFormData: CommercialTransitAccountForm): Promise<void> {
//
//         const existingUser: UserDto | null = await this.userRepository.findUser(
//             {
//                 where: {
//                     email: commercialAccountFormData.email,
//                 }
//             });
//         if (existingUser) {
//             throw new CustomError("User already exists", 409);
//         } else {
//             await this.commercialAccountRepository.createCommercialAccount({
//                 companyName: commercialAccountFormData.companyName,
//                 businessAddress: commercialAccountFormData.businessAddress,
//                 clipperCode: commercialAccountFormData.clipperCode,
//                 ratePlanId: commercialAccountFormData.ratePlanId,
//                 account: {
//                     users: [
//                         {
//                             email: commercialAccountFormData.email,
//                             password: await generatePasswordHash(commercialAccountFormData.password ?? ""),
//                             profilePicture: commercialAccountFormData.profilePicture,
//                             roleId: 4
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
//     async updateCommercialAccount(commercialAccountId: number, commercialAccountFormData: CommercialTransitAccountForm): Promise<void> {
//         const commercialAccountToUpdate: CommercialAccountDto | null = await this.commercialAccountRepository.findCommercialAccount({
//             where: {
//                 commercialAccountId: commercialAccountId
//             }
//         });
//         if (!commercialAccountToUpdate) {
//             throw new CustomError("No CommercialAccount exists with this id", 404);
//         }
//
//         await this.commercialAccountRepository.updateCommercialAccount(commercialAccountFormData, {
//             commercialAccountId: commercialAccountId
//         });
//     }
//
//     async getCommercialAccountCount(): Promise<Record<string, any>> {
//         let commercialAccountsCount: number;
//
//         commercialAccountsCount = await this.commercialAccountRepository.countCommercialAccounts({});
//
//         return { status: 200, data: { commercialAccountsCount: Math.ceil(commercialAccountsCount) } };
//     }
//
//     async deleteCommercialAccountById(commercialAccountId: number): Promise<Record<string, any>> {
//         const commercialAccountToDelete: CommercialAccountDto | null = await this.commercialAccountRepository.findCommercialAccount({
//             where: {
//                 commercialAccountId: commercialAccountId
//             }
//         });
//         if (!commercialAccountToDelete) {
//             throw new CustomError("No CommercialAccount exists with this id", 404);
//         }
//
//         const deletedCommercialAccountCount: number = await this.commercialAccountRepository.deleteCommercialAccount({
//             where: {
//                 commercialAccountId: commercialAccountId
//             }
//         });
//         if (deletedCommercialAccountCount) {
//             return { status: 200, data: { message: "CommercialAccount Deleted Successfully" } };
//         } else {
//             throw new CustomError("No CommercialAccount exists with this id", 404);
//         }
//     }
// }