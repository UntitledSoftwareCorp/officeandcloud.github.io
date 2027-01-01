import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const destination = "https://asauthorized.com";
const routes = ["/", "/privacy/", "/terms/", "/blocked/", "/blocked/app/"];
const output = "out";

function redirect(file, path) {
  const fallback = destination + path;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>As Authorized has moved</title>
  <link rel="canonical" href="${fallback}">
  <script>
    // Set each component on a fixed origin. A path starting with // must stay a path.
    const target = new URL("${destination}/");
    target.pathname = location.pathname;
    target.search = location.search;
    target.hash = location.hash;
    location.replace(target.href);
  </script>
  <noscript><meta http-equiv="refresh" content="0;url=${fallback}"></noscript>
</head>
<body><p>As Authorized has moved. <a href="${fallback}">Continue to asauthorized.com</a>.</p></body>
</html>
`);
}

// Retain the Pages domain, images and every other public file verbatim.
cpSync("public", output, { recursive: true });
for (const path of routes) redirect(join(output, path, "index.html"), path);
redirect(join(output, "404.html"), "/");
redirect(join(output, "404/index.html"), "/");
redirect(join(output, "_not-found/index.html"), "/");
writeFileSync(join(output, ".nojekyll"), "");
writeFileSync(join(output, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${destination}/sitemap.xml\n`);
