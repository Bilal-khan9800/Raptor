import {SavedAddressService} from "../service/savedAddress.service";

export class SavedAddressController {
    private savedAddressService: SavedAddressService;

    constructor() {
        this.savedAddressService = new SavedAddressService();
    }

    async addSavedAddress(patronId: number, originAddress: string, destinationAddress: string): Promise<any> {
        try {
            if (!patronId || !originAddress || !destinationAddress) {
                return {status: 400, data: {message: "Missing required fields"}};
            }
            const result = await this.savedAddressService.addSavedAddress(patronId, originAddress, destinationAddress);
            return {status: 200, data: result};
        } catch (error: any) {
            return {status: 500, data: {message: error.message}};
        }
    }

    async deleteSavedAddress(addressId: number): Promise<any> {
        try {
            await this.savedAddressService.deleteSavedAddress(addressId);
            return {status: 200, data: {success: true}};
        } catch (error: any) {
            return {status: 500, data: {message: error.message}};
        }
    }

    async getSavedAddressesByPatronId(patronId: number): Promise<any> {
        try {
            const data = await this.savedAddressService.getSavedAddressesByPatronId(patronId);
            return {status: 200, data};
        } catch (error: any) {
            return {status: 500, data: {message: error.message}};
        }
    }

    async getSavedAddressesByUserId(userId: number): Promise<any> {
        try {
            const data = await this.savedAddressService.getSavedAddressesByUserId(userId);
            return {status: 200, data};
        } catch (error: any) {
            return {status: 500, data: {message: error.message}};
        }
    }
}
