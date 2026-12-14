# CustomerRadar

A tiny App for `@altea/altea-auth-app-grants`: it shows a user's orders per customer, read from eastwind with the
user's rights narrowed by the Grant. Adapted from Agile360's Projektradar sample. One file, Node 20 or later, no
dependencies.

```powershell
node eastwind/samples/CustomerRadar/server.mjs
```

It listens on `http://localhost:9999` and expects eastwind at `http://localhost:5173` (environment variables `PORT`,
`EASTWIND_URL` and `CLIENT_ID`). Against Southwind, the Signum original, set `EASTWIND_URL` to the Southwind server
and `PASCAL_TOKENS=1` (Signum's query tokens are PascalCase).

## How it works

CustomerRadar is an OAuth 2 **public client** of eastwind, like a CLI or an MCP client: no secret, the authorization
code flow with PKCE protects it.

1. **/connect** sends the browser to eastwind's `api/connect/authorize` (with `client_id=customer-radar`, its redirect
   URL, `state`, the PKCE challenge and `scope=offline_access`).
2. eastwind shows its **consent page** (`/appGrants/authorize`): the user signs in with whatever eastwind offers and
   allows the App. On the Grant the user may **limit the App to a role** (e.g. `Customer App`) **and a customer**.
3. eastwind redirects the browser to **/callback** with a one-time code. CustomerRadar exchanges it at
   `api/connect/token` (with the PKCE verifier) for an access token, the delegated token (the user's role ∩ the
   Grant's role, carrying the Grant's customer), and a refresh token.
4. **/** runs the `Order` query with that token; with the `Customer App` role and a customer on the Grant, only that
   customer's orders come back (`EastwindTypeCondition.CurrentCustomer`). `/api/orders` returns the same as JSON.
5. **Change access** sends `prompt=consent`, so the consent page shows the existing Grant to edit; **Disconnect**
   revokes the refresh token, which revokes the Grant.

## Register it

Create the App on the App screen (an administrator):

| Field | Value |
| --- | --- |
| Name | CustomerRadar |
| Client ID | `customer-radar` |
| Client type | Public |
| Redirect URLs | `http://localhost:9999/callback` |
| State | Active |

Standard users can read Apps and manage their own Grants (`terminal/AuthRules.xml`). The `Customer App` role reads
only the orders, and the company or person, of the Grant's customer, plus the product catalog.
