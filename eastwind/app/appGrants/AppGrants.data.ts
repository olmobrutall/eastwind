import { MixinEntity } from "@altea/altea/data/entity";
import { reflect } from "@altea/altea/data/reflection";
import { implementedBy, niceName } from "@altea/altea/data/decorators";
import type { Lite } from "@altea/altea/data/lite";
import { CurrentUser } from "@altea/altea/data/security";
import { msg } from "@altea/altea/data/utils/localization";
import { RoleEntity } from "@altea/altea-auth/data/Role";
import { CompanyEntity, CustomerEntity, PersonEntity } from "../customers/Customer.data";

// Ported from Southwind (AppGrants/SouthwindAppGrants.cs): the user's choice for one App, on the consent page —
// the ROLE the App is limited to (intersected with the user's role) and the CUSTOMER it may see, through
// `EastwindTypeCondition.CurrentCustomer`. Declared on GrantEntity in entityOverrides; as every altea mixin its
// fields are inlined onto the Grant's table.
@reflect
export class EastwindGrantMixin extends MixinEntity {
    /** Intersected with the user's role: the App never gets more rights than the user, nor than this role. */
    @niceName("Limit to role")
    role: Lite<RoleEntity> | null;

    /** Only for the roles that use `EastwindTypeCondition.CurrentCustomer` (Customer App). */
    @niceName("Limit to customer")
    @implementedBy(() => [CompanyEntity, PersonEntity])
    customer: Lite<CustomerEntity> | null;

    /**
     * The customer of the current request's Grant: null when the user is not acting through an App, or the Grant
     * sets none. Southwind reads `AppGrantsLogic.CurrentGrant`; here the Grant puts it in a claim of the delegated
     * session (EastwindGrantInfo.fillClaims), which a compiled type condition can read, as `EmployeeEntity.current()`.
     */
    static currentCustomer(): Lite<CustomerEntity> | null {
        return CurrentUser.claim<Lite<CustomerEntity>>(grantCustomerClaim);
    }
}

export const grantCustomerClaim = "GrantCustomer";

export const EastwindAppGrantsMessage = {
    TheAppNeverGetsMoreRightsThanTheUserWithARoleItGetsNoMoreThanThisRoleEither: msg("The App never gets more rights than the user. With a role, it gets no more than this role either."),
    WithARoleLikeCustomerAppTheAppOnlySeesTheOrdersOfThisCustomer: msg("With a role like Customer App, the App only sees the orders of this customer."),
};
