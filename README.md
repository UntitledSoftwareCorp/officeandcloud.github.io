# Office & Cloud marketing website

The custom domain is https://officeandcloud.com/. The GitHub Pages workflow publishes only public/ after validating the release assets. It runs on main pushes and can be dispatched manually on main.

The monitoring dashboard is an interactive preview with fictional clients. At https://app.officeandcloud.com/ the same site opens the full-screen overview directly. Closing the demo returns to the marketing homepage. The app discards URL parameters and fragments on startup. Configure CloudFront to omit viewer cookies, credentials and query strings when fetching public files from the Pages origin.

The read-only AWS API at https://api.officeandcloud.com/v1/demo returns a sample fleet and grouped incidents. The request omits credentials and referrers. If the snapshot cannot be fetched or validated, the dashboard uses the same embedded sample. The report brand and alert acknowledgements stay in page memory.

Open public/index.html for offline review. To check the live integration, inspect the dashboard's data-source attribute for "api" on the production domain. Do not enable sign-in until a separate Office & Cloud authentication backend is available.

For rollback to a previous published build, rerun its deployment after confirming its contents. The preceding empty main branch has no website. To withdraw the first release, unpublish Pages without changing domain ownership or DNS.
