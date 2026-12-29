import { build } from "esbuild";
import { mkdir } from "node:fs/promises";

await mkdir("vendor", { recursive: true });

await build({
  entryPoints: ["./node_modules/@novnc/novnc/core/rfb.js"],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["es2020"],
  outfile: "vendor/novnc.js",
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
  outfile: "vendor/supabase.js",
  sourcemap: false,
});

console.log("Built local noVNC and Supabase browser modules.");
