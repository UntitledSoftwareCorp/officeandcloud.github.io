# Office & Cloud marketing website

The custom domain is https://officeandcloud.com/. The GitHub Pages workflow publishes only public/ after validating the release assets. It runs on main pushes and can be dispatched manually on main.

The monitoring dashboard is an interactive preview with fictional clients. The read-only AWS API at https://2lsux83cyk.execute-api.ca-central-1.amazonaws.com/v1/demo returns a sample fleet and grouped incidents. If the snapshot cannot be fetched or validated, the dashboard uses the same embedded sample. The report brand and alert acknowledgements stay in the browser.

Open public/index.html for offline review. To check the live integration, inspect the dashboard's data-source attribute for "api" on the production domain. Do not enable sign-in until a separate Office & Cloud authentication backend is available.

For rollback to a previous published build, rerun its deployment after confirming its contents. The preceding empty main branch has no website. To withdraw the first release, unpublish Pages without changing domain ownership or DNS.
