import * as React from "react";
import { Link, Outlet, useLocation } from "react-router";
import { Nav } from "react-bootstrap";
import { GlobalModalContainer } from "@altea/altea/client/Modals";
import Notify from "@altea/altea/client/Frames/Notify";
import { VersionChangedAlert } from "@altea/altea/client/Frames/VersionChangedAlert";
import { ErrorBoundary } from "@altea/altea/client/Components";
import * as AppContext from "@altea/altea/client/AppContext";
import { Breakpoints, useBreakpoint, useUpdatedRef } from "@altea/altea/client/Hooks";
import { LinkButton } from "@altea/altea/client/Basics/LinkButton";
import MessageModal from "@altea/altea/client/Modals/MessageModal";
import CopyButton from "@altea/altea/client/Components/CopyButton";
import { LayoutMessage } from "@altea/altea-toolbar/data/Toolbar";
import { SidebarContainer, SidebarToggleItem, type SidebarMode } from "@altea/altea-toolbar/client/SidebarContainer";
import CultureDropdown, { CultureDropdownMenuItem } from "@altea/altea/client/CultureDropdown";
import { ThemeModeSelector } from "@altea/altea/client/Components/ThemeModeSelector";
import LoginDropdown from "@altea/altea-auth/client/public/LoginDropdown";
import { AuthClient } from "@altea/altea-auth/client/AuthClient";
import { OmniboxPermission } from "@altea/altea-omnibox/data/OmniboxMessages";
import { ThemeSelector } from "./ThemeSelector";
import { currentMode } from "./eastwindMode.data";

// LAZY, and not for weight alone: each reaches `Navigator`, which throws if it is imported into a boot
// graph with no logged-in user (see its guard). This shell is the SPA's entry module, so a static import
// would be evaluated before `boot()` runs `autoLogin`. Every render below is behind `hasUser`.
const ToolbarRenderer = React.lazy(() => import("@altea/altea-toolbar/client/Renderers/ToolbarRenderer"));
const OmniboxAutocomplete = React.lazy(() => import("@altea/altea-omnibox/client/OmniboxAutocomplete"));
const AlertDropdown = React.lazy(() => import("@altea/altea-alert/client/AlertDropdown"));
const WhatsNewDropdown = React.lazy(() => import("@altea/altea-whats-new/client/WhatsNewDropdown"));
const ChangeLogViewer = React.lazy(() => import("@altea/altea/client/Basics/ChangeLogViewer"));
const ChatbotButton = React.lazy(() => import("@altea/altea-agent/client/ChatbotButton"));

// The app shell, as Southwind's (Layout.tsx): the SIDEBAR runs the full height of the window with the
// wordmark at its top, and the navbar (sidebar toggle, omnibox, the bells, the pickers and the user dropdown)
// sits in the page column, above the routed page. Logged out there is no sidebar and the wordmark moves to
// the navbar. Divergences: no Swagger link (altea serves no Swagger UI), MCP points at altea's /api/mcp,
// and the skip link + the per-route error boundary are altea's.

// Re-render this shell whenever the current user changes (login / logout / switch user).
function useRerenderOnUserChange(): void {
    const [, setN] = React.useState(0);
    React.useEffect(() => {
        const fn = (): void => setN(n => n + 1);
        AppContext.currentUserChanged.push(fn);
        return () => {
            const i = AppContext.currentUserChanged.indexOf(fn);
            if (i >= 0) AppContext.currentUserChanged.splice(i, 1);
        };
    }, []);
}

export default function Layout(): React.JSX.Element {
    const location = useLocation();
    useRerenderOnUserChange();

    const [refreshId, setRefreshId] = React.useState(0);

    const isMobile = useBreakpoint() <= Breakpoints.sm;

    const itemStorageKey = "SIDEBAR_MODE";

    React.useEffect(() => {
        if (isMobile)
            setSidebarMode("Hidden");
        else
            setSidebarMode(window.localStorage.getItem(itemStorageKey) as SidebarMode | null ?? "Wide");
    }, [isMobile]);

    const [sidebarMode, setSidebarMode] = React.useState<SidebarMode>(isMobile ? "Hidden" : window.localStorage.getItem(itemStorageKey) as SidebarMode | null ?? "Wide");
    const sidebarModeRef = useUpdatedRef(sidebarMode);

    React.useEffect(() => {
        AppContext.Expander.Options.onGetExpanded = () => sidebarModeRef.current != "Wide";
        AppContext.Expander.Options.onSetExpanded = (isExpanded: boolean) => setSidebarMode(isExpanded ? (isMobile ? "Hidden" : "Narrow") : "Wide");
    }, []); //Sidebar

    function resetUI() {
        setRefreshId(rID => rID + 1);
    };

    React.useEffect(() => {
        AppContext.setResetUI(resetUI);
        return () => AppContext.setResetUI(() => { });
    }, []);

    function handleMcpClick(e: React.MouseEvent<any>) {
        e.preventDefault();
        import("@altea/altea-rest/client/RestApiKeyClient")
            .then(file => file.RestApiKeyClient.API.getCurrentRestApiKey())
            .then(key => {
                const mcpUrl = window.location.origin + AppContext.toAbsoluteUrl("/api/mcp?apiKey=" + (key || ""));
                return MessageModal.show({
                    title: "MCP",
                    buttons: "ok",
                    message:
                        <div className="d-flex align-items-start gap-2">
                            <code className="mb-0 text-break">{mcpUrl}</code>
                            <CopyButton getText={() => mcpUrl} title="Copy MCP URL">Copy</CopyButton>
                        </div>
                });
            });
    } //MCP

    const hasUser = AppContext.currentUser != null;

    function renderTitle() {
        return (
            <div className="sf-sidebar-title" style={{
                transition: "all 200ms",
                padding: !hasUser ? "0 0 0 10px" : sidebarMode == "Wide" ? "10px 25px" : "10px 10px 10px 14px",
            }}>
                <Link to="/" className="navbar-brand m-0">
                    {hasUser && sidebarMode == "Narrow" ? "EW" : "eastwind"}
                </Link>
            </div>
        );
    }

    return (
        <ErrorBoundary>
            {/* The shell OWNS the viewport height (site.css .sf-app-shell): the document never scrolls, the
                sidebar and the page each scroll on their own. */}
            <div className="sf-app-shell" key={refreshId}>
                <Notify />
                {/* Skip-link: the first tab stop jumps past the
                    sidebar's nav items straight to the page. */}
                <a href="#sf-main-content" className="visually-hidden-focusable">{LayoutMessage.JumpToMainContent.niceToString()}</a>
                <SidebarContainer
                    isMobile={isMobile}
                    mode={sidebarMode}
                    sidebarContent={
                        hasUser ? <React.Suspense fallback={null}>
                            {renderTitle()}
                            <ToolbarRenderer
                                onAutoClose={isMobile ? () => setSidebarMode("Hidden") : undefined}
                            />
                        </React.Suspense> :
                            undefined}>

                    <nav className="main-toolbar navbar navbar-expand flex-shrink-0">

                        {hasUser && <div className="navbar-nav"><SidebarToggleItem isMobile={isMobile} mode={sidebarMode} setMode={mode => {
                            setSidebarMode(mode);
                            if (!isMobile)
                                window.localStorage.setItem(itemStorageKey, mode);
                        }} /></div>}

                        {!hasUser && renderTitle()}

                        <div style={{ flex: "1", marginRight: "15px" }}>
                            {/* The omnibox. Only for a logged-in user: the
                                /api/omnibox route asserts OmniboxPermission.ViewOmnibox. */}
                            {hasUser && AuthClient.isPermissionAuthorized(OmniboxPermission.ViewOmnibox) && <React.Suspense fallback={null}>
                                <OmniboxAutocomplete inputAttrs={{ className: "form-control omnibox" }} />
                            </React.Suspense>}
                        </div>

                        <div className="navbar-nav ms-auto me-2">
                            {/* The alerts BELL: the unattended
                                count, and a panel of toasts that attends an alert when you close it. */}
                            {hasUser && <React.Suspense fallback={null}><AlertDropdown /></React.Suspense>}
                            {/* The release-notes BULLHORN: the
                                unread count, and a toast per news item that marks it read when you close it. */}
                            {hasUser && !currentMode().legacyMode && <React.Suspense fallback={null}><WhatsNewDropdown /></React.Suspense>}
                            {/* The change log: what changed in
                                each deployment, badged with how many the user has not read. */}
                            {hasUser && <React.Suspense fallback={null}><ChangeLogViewer /></React.Suspense>}

                            {hasUser && /*MCP*/<Nav.Item>
                                <LinkButton className="nav-link" onClick={handleMcpClick} title="MCP Server URL">&nbsp; MCP</LinkButton>
                            </Nav.Item> /*MCP*/}

                            {!hasUser && <CultureDropdown isMobile={isMobile} />}
                            {/* The PALETTE picker: any bootswatch theme, or plain bootstrap. */}
                            <ThemeSelector />
                            <ThemeModeSelector
                                onSetMode={mode => {
                                    var navbar = document.querySelector<HTMLElement>(".main-toolbar")!;
                                    navbar.classList.toggle("bg-dark", mode == "dark");
                                    navbar.classList.toggle("bg-light", mode == "light");
                                    navbar.dataset.bsTheme = mode;
                                }} /*onSetMode */
                            />
                            <LoginDropdown
                                changePasswordVisible={AuthClient.getAuthenticationType() != "azureAD"}
                                extraMenuItems={u => hasUser && <CultureDropdownMenuItem />}
                            />{/*LoginDropdown*/}
                        </div>
                    </nav>

                    {/* A <main> (Frames.css makes it a growing flex column, which #hero fills), the page's own
                        scroll pane, and Southwind's pt-2 — #hero's negative margin cancels it (site.css). */}
                    <main tabIndex={-1} id="sf-main-content" className="container-fluid overflow-auto pt-2">
                        <VersionChangedAlert />
                        <ErrorBoundary deps={[location.pathname + location.search]}>
                            <Outlet context={{ sidebarMode }} />
                        </ErrorBoundary>
                        {/* The chatbot's floating button, lazy-imported. Only for a
                            logged-in user: every skill it can reach reads the database as that user. */}
                        {hasUser && <React.Suspense fallback={null}><ChatbotButton /></React.Suspense>}
                    </main>
                </SidebarContainer>
                <GlobalModalContainer />
            </div>
        </ErrorBoundary>
    );
}
