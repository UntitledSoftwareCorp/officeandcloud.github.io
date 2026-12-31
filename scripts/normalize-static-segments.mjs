import { copyFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";

// Next 16.5.3 replaces "/" with "." in exported router filenames, but
// path.relative() uses "\\" on Windows. Match the Linux Pages build so
// local static previews can load nested routes such as /privacy/.
if (process.platform === "win32") {
  for (const file of readdirSync("out", { recursive: true })) {
    if (!file.endsWith(".txt")) continue;
    const parts = file.split(sep);
    const start = parts.findIndex((part) => part.startsWith("__next."));
    if (start === -1 || start === parts.length - 1) continue;

    const target = join("out", ...parts.slice(0, start), parts.slice(start).join("."));
    copyFileSync(join("out", file), target);
  }
}
