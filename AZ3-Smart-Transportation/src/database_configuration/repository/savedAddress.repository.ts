import {SavedAddress} from "../pg.db";
import {SavedAddressDto} from "../../util/interface.utility";

export class SavedAddressRepository {
    constructor() {
    }

    async addSavedAddress(patronId: number, originAddress: string, destinationAddress: string): Promise<SavedAddressDto> {
        // Check if exists to prevent duplicates
        const existing = await SavedAddress.findOne({
            where: {
                patronId: patronId,
                originAddress: originAddress,
                destinationAddress: destinationAddress
            }
        });

        if (existing) {
            return existing.toJSON() as SavedAddressDto;
        }

        const created = await SavedAddress.create({
            patronId,
            originAddress,
            destinationAddress
        });
        return created.toJSON() as SavedAddressDto;
    }

    async deleteSavedAddress(addressId: number): Promise<number> {
        return await SavedAddress.destroy({
            where: {
                addressId
            }
        });
    }

    async getSavedAddressesByPatronId(patronId: number): Promise<SavedAddressDto[]> {
        const savedAddresses = await SavedAddress.findAll({
            where: {
                patronId
            },
            order: [['createdAt', 'DESC']]
        });
        return savedAddresses.map(address => address.toJSON() as SavedAddressDto);
    }
}
