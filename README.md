# Office & Cloud website and sign-in

The custom domain is https://officeandcloud.com/. The GitHub Pages workflow publishes only public/ after validating the release assets. It runs on main pushes and can be dispatched manually on main.

The marketing dashboard is an interactive preview with fictional clients. It stays on the marketing site. Log in opens https://app.officeandcloud.com/ and Create account uses the same address with #signup.

CloudFront maps the app root and /index.html to /product.html. A direct visit to product.html on the marketing hostname goes to the app without forwarding parameters. The distribution only retrieves allowlisted assets and omits viewer cookies, credentials and query strings from origin requests. The app reads the OAuth callback from the browser address and immediately clears it.

The app uses the OfficeAndCloud-Product stack in Canada Central. If its outputs change, update the public client ID, API URL and managed login URL in public/auth.js and the connection allowlist in public/product.html. No client secret is used. The browser uses authorization code with PKCE. Refresh and access tokens remain in memory. On reload the browser reauthorizes through the managed login session.

The signed-in workspace loads private monitors, grouped incidents and UTC reports from the product API. Google Workspace and Microsoft 365 connection management use the OfficeAndCloud-Microsoft Endpoint output, pinned in auth.js and the product.html connection policy. The backend checks registered monitors every 15 minutes. No client secrets belong in the Pages bundle. The signed-in app has no fallback to the sample fleet. Keep the CloudFront allowlist in the officeandcloud-app repository and the Pages workflow checks aligned when adding assets.

The Websites view uses the OfficeAndCloud-Sites Endpoint at /v1/sites for HTTPS checks, shared connections, per-site cost readings and on-demand Cognito user pages. Pin the origin in auth.js and product.html. Include sites.js and sites.css in both the app allowlist and the Pages workflow. Directory results belong only in the open authenticated dialog. Monthly reports request scoped cost snapshots separately and must remain usable when billing data is delayed or unavailable.

Cloud accounts uses POST /v1/sites for shared AWS accounts and their EC2 monitors. The shared wizard in sites.js opens a prefilled CloudFormation review page and polls for role verification. Keep manual downloads under Advanced setup and keep temporary URLs out of logs and storage. Sites and EC2 use one connection per AWS account with optional Cost Explorer, Cognito and regional EC2 permissions. Deploy the matching Sites and Product APIs before publishing the dashboard.

Azure and Google Cloud also share connections between Websites and Cloud accounts via POST /v1/sites. The guided wizard generates a Bash script for the provider's Cloud Shell. Users choose VM status and/or costs for one Azure subscription or Google Cloud project. Only the nonsecret identifiers printed by the script belong in the result box. Legacy dedicated VM monitors use the separate OfficeAndCloud-Infrastructure Endpoint for POST /v1/cloud. Pin it in both public/auth.js and the connect-src policy in public/product.html. The setup dialogs support read-only AWS EC2, Azure VMs and Google Compute Engine status. Keep public/infrastructure.js and public/infrastructure.css in the deployment checks and CloudFront allowlist. Use only sample counts on the public site. The backend README lists permissions and credential rotation steps.

Google Workspace supports public provider status alone and optional read-only organisation usage. Configure a dedicated internal Google web OAuth client with the exact callback https://app.officeandcloud.com/google-callback.html. The callback clears URL parameters and sends the response over a single-use, same-origin channel. Keep both callback files, the app's Google setup script and its stylesheet on the CloudFront allowlist. The primary Cognito callback remains at the app root. Full setup is documented in the backend README.

The read-only AWS API at https://api.officeandcloud.com/v1/demo returns a sample fleet and grouped incidents. The request omits credentials and referrers. If the snapshot cannot be fetched or validated, the dashboard uses the same embedded sample. The report brand and alert acknowledgements stay in page memory.

Open public/index.html for offline demo review. Check the live dashboard's data-source attribute for "api" on the marketing domain. Verify new account registration, login, monitor setup and logout on the app domain.

For rollback, use a compatible Pages deployment containing the product assets. Avoid deploying an older demo-only build while CloudFront points at product.html.
