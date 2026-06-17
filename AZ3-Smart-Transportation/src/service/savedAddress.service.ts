import {SavedAddressRepository} from "../database_configuration/repository/savedAddress.repository";
import {SavedAddressDto} from "../util/interface.utility";
import {Account, User} from "../database_configuration/pg.db";

export class SavedAddressService {
    private savedAddressRepository: SavedAddressRepository;

    constructor() {
        this.savedAddressRepository = new SavedAddressRepository();
    }

    async addSavedAddress(patronId: number, originAddress: string, destinationAddress: string): Promise<SavedAddressDto> {
        return await this.savedAddressRepository.addSavedAddress(patronId, originAddress, destinationAddress);
    }

    async deleteSavedAddress(addressId: number): Promise<number> {
        return await this.savedAddressRepository.deleteSavedAddress(addressId);
    }

    async getSavedAddressesByPatronId(patronId: number): Promise<SavedAddressDto[]> {
        return await this.savedAddressRepository.getSavedAddressesByPatronId(patronId);
    }

    async getSavedAddressesByUserId(userId: number): Promise<SavedAddressDto[]> {
        const user: any = await User.findByPk(userId, {
            include: [{
                model: Account,
                as: 'account',
                attributes: ['patronAccountId']
            }]
        });

        if (!user || !user.account || !user.account.patronAccountId) {
            return [];
        }

        return await this.savedAddressRepository.getSavedAddressesByPatronId(user.account.patronAccountId);
    }
}
