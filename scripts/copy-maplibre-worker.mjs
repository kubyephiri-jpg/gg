// Copies the MapLibre worker next to the app so the map works inside Next.js and the Android app.
// Runs automatically before `npm run dev` and `npm run build`.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, "..")
const src = join(root, "node_modules", "maplibre-gl", "dist", "maplibre-gl-worker.mjs")
if (!existsSync(src)) { console.error("maplibre-gl is not installed. Run: npm install"); process.exit(1) }
const polyfills = readFileSync(join(here, "worker-polyfills.js"), "utf8")
mkdirSync(join(root, "public"), { recursive: true })
writeFileSync(join(root, "public", "maplibre-gl-worker.js"), polyfills + "\n" + readFileSync(src, "utf8"))
console.log("maplibre worker copied to public/maplibre-gl-worker.js")
