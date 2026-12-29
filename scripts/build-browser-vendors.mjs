import { build } from "esbuild";
import { mkdir } from "node:fs/promises";

await mkdir("vendor", { recursive: true });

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
