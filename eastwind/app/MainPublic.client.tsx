import * as React from "react";
import { ajaxGet } from "@altea/altea/client/Services";
import { FULL_MODE, setCurrentMode, type EastwindMode } from "./eastwindMode.data";
import { createRoot, type Root } from "react-dom/client";
import { createBrowserRouter, RouterProvider, type RouteObject } from "react-router";
import { ReactWidgetsLocalization } from "@altea/altea/client/Lines/ReactWidgetsLocalizer";
import { library } from "@fortawesome/fontawesome-svg-core";
import { fas } from "@fortawesome/free-solid-svg-icons";
import { far } from "@fortawesome/free-regular-svg-icons";
import { fab } from "@fortawesome/free-brands-svg-icons";
import { loadReflectionMetadata } from "@altea/altea/client/ReflectionClient";
import { CultureClient } from "@altea/altea/client/CultureClient";
import { SessionSharing, NotifyPendingFilter, VersionFilter } from "@altea/altea/client/Services";
import { VersionChangedAlert } from "@altea/altea/client/Frames/VersionChangedAlert";
import Notify from "@altea/altea/client/Frames/Notify";
import * as AppContext from "@altea/altea/client/AppContext";
import ErrorModal from "@altea/altea/client/Modals/ErrorModal";
import { AuthClient } from "@altea/altea-auth/client/AuthClient";
import { VisualTipClient } from "@altea/altea/client/Basics/VisualTipClient";
import { ResetPasswordClient } from "@altea/altea-auth-reset-password/client/ResetPasswordClient";
import { OpenIDClient } from "@altea/altea-auth-openid/client/OpenIDClient";
import { AppGrantsClient } from "@altea/altea-auth-app-grants/client/AppGrantsClient";
import { OpenIDAuthenticator } from "@altea/altea-auth-openid/client/OpenIDAuthenticator";
import { AzureADAuthenticator } from "@altea/altea-auth-azuread/client/AzureADAuthenticator";
import { WindowsADAuthenticator } from "@altea/altea-auth-windowsad/client/WindowsADAuthenticator";
import { EntityOverrides } from "./entityOverrides.data";
import { showBootFailure } from "./bootFailure.client";
import Layout from "./Layout";
import Home from "./Home";
import { PublicClient } from "./publicApi/PublicClient.client";
import NotFound from "./NotFound";

// The SPA bootstrap. The route table and the React ROOT are built from scratch on every credential change,
// because which routes EXIST depends on who is logged in — that IS the client-side authorization model.
// Why each line is where it is is recorded in the repo AGENTS.md.

// The icon packs, BRANDS included — without it the two `["fab", …]` icons in the workspace render as an
// empty span.
library.add(fas, far, fab);

// Wire the global error / unhandled-rejection handlers.
ErrorModal.register();

// The user name of the server's configured ANONYMOUS USER (starter.server.ts: `AuthLogic.start(sb,
// "System", "Anonymous")`), a literal here.
const ANONYMOUS_USER_NAME = "Anonymous";

let root: Root | undefined = undefined;

// Resolve who is logged in, build the route table for that user, then throw the React root away and build
// a new one over the new router.
async function reload(): Promise<void> {

    // Resolve the current user from a stored token before anything reads it.
    await AuthClient.autoLogin();

    // Must come BEFORE the registration calls below: everything they register lives in the client state
    // this drops.
    AppContext.newClientState();

    const routes: RouteObject[] = [];

    // The ANONYMOUS app route: the self-service registration page an employee hands out as
    // `/registerUser/<their id>`. The OTHER anonymous surface, the /publicCatalog shop window, is not here
    // — it is server-rendered and is its own document (app/ssr/SsrHost.server.ts), which is why Home
    // redirects a logged-out visitor to it with a real navigation rather than an in-app one.
    PublicClient.startPublic(routes);

    // Public auth routes (login / change password) — always registered, so they work with no user.
    // `userTicket: true` renders the "Remember me" checkbox; the server half is opted into separately by
    // `UserTicketLogic.start` in the Starter. The authenticator MUST precede autoLogin, which consults it.
    AuthClient.startPublic(routes, { userTicket: true });
    AuthClient.registerUserTicketAuthenticator();

    // The session cache of "which tips has this user read". PUBLIC, because the login screen renders
    // SearchControls too, and because the reset it registers must be in place before the first user change.
    VisualTipClient.start();

    // The reset-password pages and the OpenID callback route — PUBLIC for the obvious reason.
    ResetPasswordClient.startPublic(routes);
    OpenIDClient.startPublic(routes);

    // The App Grants consent page: reached by a redirect from /api/connect/authorize, before the user has signed in.
    AppGrantsClient.startPublic(routes);//AppGrants

    // The anonymous user is excluded explicitly: with the server's anonymous user configured, a session
    // could be authenticated AS it, and such a session is not an admin session.
    const user = AuthClient.currentUser();
    const isFull = user != null && user.userName != ANONYMOUS_USER_NAME;

    if (isFull)
        (await import("./MainAdmin.client")).startFull(routes, mode.legacyMode);

    // Boot straight into the remembered culture, so the first paint is already translated. AFTER the route
    // build — the metadata blob's symbol ids and per-module hooks need those modules imported first.
    await loadReflectionMetadata({ culture: CultureClient.savedCulture() });

    const router = createBrowserRouter([{
        path: "/",
        element: <Layout />,
        children: [
            { index: true, element: <Home /> },
            ...routes,
            { path: "*", element: <NotFound /> },
        ],
    }]);

    // Give AppContext the DataRouter so Navigator.navigate / pushOrOpenInTab do SPA navigation.
    AppContext.setRouter(router);

    const el = document.getElementById("root");
    if (el == null)
        return;

    // The root is unmounted and re-created because the router OBJECT is new, and RouterProvider does not
    // accept a different router on a re-render.
    if (root)
        root.unmount();
    root = createRoot(el);
    root.render(<App router={router} />);
}

// Remount the tree on resetUI (a metadata refetch, a switch-user) so components re-read the new role's
// data. The heavier "the route table itself changed" case is `reload()` above.
function App({ router }: { router: Parameters<typeof RouterProvider>[0]["router"] }): React.JSX.Element {
    const [key, setKey] = React.useState(0);
    React.useEffect(() => {
        AppContext.setResetUI(() => setKey(k => k + 1));
        return () => AppContext.setResetUI(() => { });
    }, []);
    // ONE provider for react-widgets' own localization, wrapped around the whole router. Each widget site
    // used to wrap itself, which bought nothing and meant a newly added react-widgets control silently
    // rendered its built-in English until someone remembered to wrap it.
    return (
        <ReactWidgetsLocalization>
            <RouterProvider key={key} router={router} />
        </ReactWidgetsLocalization>
    );
}

/** The stashed router Location → a url string: altea's `navigate` takes a plain string, not a `To`. */
function backUrl(loc: AppContext.RouterLocation | undefined): string | undefined {
    return loc?.pathname == null ? undefined : loc.pathname + (loc.search ?? "") + (loc.hash ?? "");
}

// This deployment's mode, fetched once at boot. Defaults to the full module set, which is what an
// unreachable route or an older server means.
let mode: EastwindMode = FULL_MODE;

async function boot(): Promise<void> {
    // FIRST, before anything is fetched or rendered: MSAL lands its login / logout popup on this same url,
    // so when that is what this document is, it only hands the response back to the main window — which
    // then closes it. There is no application to start here.
    if (await AzureADAuthenticator.handlePopupResponse())
        return;

    // This deployment's MODE, from the SERVER — the flag lives in its environment, and EntityOverrides runs
    // on both tiers and must reach the same answer. Anonymous and first: everything below is downstream.
    mode = await ajaxGet<EastwindMode>({ url: "/api/eastwind/appMode" }).catch(() => FULL_MODE);
    setCurrentMode(mode);

    EntityOverrides.start({ legacyMode: mode.legacyMode });

    // Route the ajax pending-request count to the Notify host; the <Notify/> host is mounted in Layout.
    NotifyPendingFilter.notifyPendingRequests = pending => Notify.getSingleton()?.notifyPendingRequest(pending);

    // A newer server build answered: Layout's <VersionChangedAlert/> asks the user to reload (as Southwind).
    VersionFilter.versionHasChanged = () => VersionChangedAlert.forceUpdateSingletone?.();

    // Cross-tab session sharing: a NEW tab asks any other open tab for its sessionStorage, so the auth
    // token carries over. Before the auth wiring and before reload, and awaited.
    await SessionSharing.setAppNameAndRequestSessionStorage("eastwind");

    // Host hooks for the auth module: a credential change changes which routes exist. onLogin rebuilds
    // then navigates; onLogout navigates then rebuilds.
    AuthClient.Options.onLogin = (back?: string) => {
        void reload().then(() => AppContext.navigate(backUrl(AppContext.location().state?.back) ?? (back || "/")));
    };
    AuthClient.Options.onLogout = async () => { AppContext.navigate("/"); await reload(); };

    // DEV-ONLY password-less login: the form drops its password field and sends the user name as the
    // password, which the dev seed hashes as each user's password. `import.meta.env.DEV` is statically
    // replaced by Vite, so this is dead code in a production build.
    AuthClient.Options.passwordIsUsername = import.meta.env.DEV && import.meta.env.VITE_PASSWORD_IS_USERNAME == "true";

    // The DIRECTORY authenticators, registered BEFORE the first reload and awaited (each asks the server
    // for its configuration). Both stand down silently when their module is not configured.
    await Promise.all([
        AzureADAuthenticator.registerAzureADAuthenticator(),
        OpenIDAuthenticator.registerOpenIDAuthenticator(),
    ]);

    // Windows integrated authentication is the exception: it cannot self-gate (see env.d.ts).
    if (import.meta.env.VITE_WINDOWS_AUTH == "true")
        WindowsADAuthenticator.registerWindowsAuthenticator();

    await reload();
}

boot().catch(err => {
    console.error("[eastwind boot] failed:", err);
    showBootFailure(err);
});
