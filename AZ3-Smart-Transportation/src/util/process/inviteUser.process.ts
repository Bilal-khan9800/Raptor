import {UserInvitationDto} from "../interface.utility";
import {UserInvitationRepository} from "../../database_configuration/repository/userInvitation.repository";
import {findSmsCapableUsNumberTwilio, getSmsMessage, sendSmsTwilio} from "../helper.utility";


async function fetchPendingInvitedUser() {
    const pendingInvitedUsers: Array<UserInvitationDto> = await (new UserInvitationRepository().findUserInvitations({
        where: {
            status: ["PENDING"]
        }
    }));

    const serviceNumber: string | null = await findSmsCapableUsNumberTwilio();
    const invitationMessage = await getSmsMessage();

    if (serviceNumber && invitationMessage) {
        await Promise.all(pendingInvitedUsers.map(async (invitedUser) => {

            const smsSid: string | null = await sendSmsTwilio(invitedUser.inviteePhone, serviceNumber,
                await getSmsMessage()
            );

            if (smsSid) {
                await new UserInvitationRepository().updateUserInvitation(
                    {smsSid: smsSid, status: "SENT"}, {invitationId: invitedUser.invitationId}
                );
            } else {
                await new UserInvitationRepository().updateUserInvitation(
                    {status: "SENT_FAILED"}, {invitationId: invitedUser.invitationId}
                );
            }

        }));
    }
}

(async () => {
    try {
        await fetchPendingInvitedUser();
        process.exit(0);
    } catch (error: any) {
        process.exit(1);
    }
})();