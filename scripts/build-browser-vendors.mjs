import { build } from "esbuild";
import { cp, mkdir, readdir } from "node:fs/promises";

await mkdir("public/vendor", { recursive: true });

await build({
  stdin: {
    contents: 'export { default } from "@novnc/novnc";',
    resolveDir: process.cwd(),
    sourcefile: "novnc-browser-entry.js",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2020"],
  outfile: "public/vendor/novnc.js",
  sourcemap: false,
});

await build({
  stdin: {
    contents: 'export { createClient } from "@supabase/supabase-js";',
    resolveDir: process.cwd(),
    sourcefile: "supabase-browser-entry.js",
    loader: "js",
  },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2020"],
  outfile: "public/vendor/supabase.js",
  sourcemap: false,
});


const excluded = new Set([".git", ".vercel", "node_modules", "api", "scripts", "supabase", "lib", "public", "cpanel-deployment"]);
for (const entry of await readdir(".")) {
  if (excluded.has(entry)) continue;
  await cp(entry, `public/${entry}`, { recursive: true, force: true });
}
await mkdir("cpanel-deployment/vendor", { recursive: true });
await cp("public/vendor", "cpanel-deployment/vendor", { recursive: true, force: true });
console.log("Built and staged local noVNC, Supabase, and website assets in public/ and cpanel-deployment/vendor/.");

