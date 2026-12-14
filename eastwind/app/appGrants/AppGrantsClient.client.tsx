import * as React from "react";
import type { ClientBuilder } from "@altea/altea/client/ClientBuilder";
import { Navigator } from "@altea/altea/client/Navigator";
import { EntityLine } from "@altea/altea/client/Lines/EntityLine";
import type { TypeContext } from "@altea/altea/client/TypeContext";
import { AppGrantsClient } from "@altea/altea-auth-app-grants/client/AppGrantsClient";
import { GrantEntity } from "@altea/altea-auth-app-grants/data/AppGrants";
import { EastwindAppGrantsMessage, EastwindGrantMixin } from "./AppGrants.data";

// The App and Grant views, and eastwind's two limits on each Grant (the consent page is public: MainPublic). Ported from Southwind
// (AppGrants/SouthwindAppGrantsClient.tsx).
export namespace EastwindAppGrantsClient {

    export function start(cb: ClientBuilder): void {
        AppGrantsClient.start(cb);

        // Also on the consent page: the user limits the App to a role and / or a customer.
        Navigator.getSettings(GrantEntity)!.overrideView(rep => {
            rep.insertAfterLine(g => g.user, ctx => [<GrantLimits key="eastwind-grant-limits" ctx={ctx} />]);
        });
    }
}

function GrantLimits(p: { ctx: TypeContext<GrantEntity> }): React.JSX.Element {
    const ctx = p.ctx.subCtx({ labelColumns: 3 });
    return (
        <div className="my-3">
            <EntityLine ctx={ctx.subCtx(g => g.mixin(EastwindGrantMixin).role)}
                helpText={EastwindAppGrantsMessage.TheAppNeverGetsMoreRightsThanTheUserWithARoleItGetsNoMoreThanThisRoleEither.niceToString()} />
            <EntityLine ctx={ctx.subCtx(g => g.mixin(EastwindGrantMixin).customer)}
                helpText={EastwindAppGrantsMessage.WithARoleLikeCustomerAppTheAppOnlySeesTheOrdersOfThisCustomer.niceToString()} />
        </div>
    );
}
