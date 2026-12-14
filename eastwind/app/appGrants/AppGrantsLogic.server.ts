import type { SchemaBuilder } from "@altea/altea/server/schema";
import type { Lite } from "@altea/altea/data/lite";
import type { UserWithClaims } from "@altea/altea/data/security";
import type { RoleEntity } from "@altea/altea-auth/data/Role";
import { TypeConditionLogic } from "@altea/altea-auth/server/TypeConditionLogic";
import { AppGrantsLogic, GrantInfo } from "@altea/altea-auth-app-grants/server/AppGrantsLogic";
import { AppGrantsServer } from "@altea/altea-auth-app-grants/server/AppGrantsServer";
import type { GrantEntity } from "@altea/altea-auth-app-grants/data/AppGrants";
import { CompanyEntity, PersonEntity, type CustomerEntity } from "../customers/Customer.data";
import { OrderEntity } from "../orders/Order.data";
import { EastwindTypeCondition } from "../globals/ApplicationConfiguration.data";
import { EastwindGrantMixin, grantCustomerClaim } from "./AppGrants.data";

// Apps (CLI, MCP clients, third-party web apps) acting on behalf of users, limited by EastwindGrantMixin. Ported
// from Southwind (AppGrants/SouthwindAppGrantsLogic.cs).

/** An active Grant in eastwind: the role of the App and the customer it may see. */
export class EastwindGrantInfo extends GrantInfo {
    readonly role: Lite<RoleEntity> | null;
    /** The customer whose orders the App may see; null: all. */
    readonly customer: Lite<CustomerEntity> | null;

    constructor(grant: GrantEntity) {
        super(grant);
        const gm = grant.mixin(EastwindGrantMixin);
        this.role = gm.role;
        this.customer = gm.customer;
    }

    // Southwind's type condition reads AppGrantsLogic.CurrentGrant; here it reads this claim (EastwindGrantMixin.currentCustomer).
    override fillClaims(userWithClaims: UserWithClaims): void {
        userWithClaims.claims[grantCustomerClaim] = this.customer;
    }
}

export namespace EastwindAppGrantsLogic {
    export function start(sb: SchemaBuilder, options: { allowHttp: boolean }): void {
        if (sb.alreadyDefined(start))
            return;

        AppGrantsLogic.start(sb, grant => new EastwindGrantInfo(grant));
        AppGrantsLogic.registerUserTypeCondition(EastwindTypeCondition.UserEntities);

        // Without a Grant, or a Grant with no customer, everything passes: the role decides.
        TypeConditionLogic.registerCompile(EastwindTypeCondition.CurrentCustomer, OrderEntity,
            o => EastwindGrantMixin.currentCustomer() == null || o.customer.is(EastwindGrantMixin.currentCustomer()));
        TypeConditionLogic.registerCompile(EastwindTypeCondition.CurrentCustomer, CompanyEntity,
            c => EastwindGrantMixin.currentCustomer() == null || c.is(EastwindGrantMixin.currentCustomer()));
        TypeConditionLogic.registerCompile(EastwindTypeCondition.CurrentCustomer, PersonEntity,
            p => EastwindGrantMixin.currentCustomer() == null || p.is(EastwindGrantMixin.currentCustomer()));

        if (sb.webBuilder)
            AppGrantsServer.start(sb.webBuilder, options);
    }
}
