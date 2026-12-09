// Runs after `next build`. Makes it obvious whether the web files that the Android app will use are fresh.
import { existsSync, statSync, readdirSync, readFileSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const out = join(root, "out")
if (!existsSync(out)) { console.error("\n!! No 'out' folder. The Android app has nothing new to show. Check the build errors above.\n"); process.exit(1) }
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
const js = walk(join(out, "_next")).filter((f) => f.endsWith(".js"))
const has = (needle) => js.some((f) => readFileSync(f, "utf8").includes(needle))
const age = Math.round((Date.now() - statSync(join(out, "index.html")).mtimeMs) / 1000)
console.log(`\nout/ built ${age}s ago`)
const checks = [["Go back button wiring", "Go back"], ["View on map button", "View on map"], ["map worker", "maplibre-gl-worker.js"]]
let bad = false
for (const [name, needle] of checks) { const ok = has(needle); if (!ok) bad = true; console.log(`${ok ? "OK " : "MISSING"}  ${name}`) }
if (!existsSync(join(out, "maplibre-gl-worker.js"))) { bad = true; console.log("MISSING  out/maplibre-gl-worker.js") }
if (bad) { console.error("\n!! The build is missing new code. Do not install the APK yet.\n"); process.exit(1) }
console.log("Build looks good. Now run: npx cap sync android\n")
