#!/usr/bin/env node
// Releases the RAPTOR engine and its map page from this repo: checks, build, pack, tag, upload over SSH, and the
// server script (~/deploy/raptor.sh on the Raptor droplet) puts it live with a health check and automatic rollback.
// Nothing runs on GitHub, and this repo's release does not depend on any other repo.
//
//   npm run release                 release what is pushed to origin/main
//   npm run release -- --dry-run    everything except tag, upload and deploy
//   npm run release -- --status     what is live
//   npm run release -- --rollback   put the previous release back
//   npm run release -- --logs       recent log lines
//
// Env: RAPTOR_DEPLOY_SSH (ssh target, default "az3-raptor-deploy"), RELEASE_SKIP_CHECKS=1 (only for a re-run you
// just checked). Packages are staged in the system temp folder, so no build output is left here.
import {execFileSync, execSync} from "node:child_process";
import {builtinModules, createRequire} from "node:module";
import {cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const CONFIG = {
    app: "raptor",
    branch: "main",
    ssh: "az3-raptor-deploy",
    sshEnv: "RAPTOR_DEPLOY_SSH",
    checks: ["npm test", "npm run lint"],
    build: "npm run build",
    // The map page's VITE_* values are production settings, so they come from the server.
    buildEnvFile: "raptor/shared/frontend.env",
    // The engine's files at the release root, the map page in dist/ (server.py serves it).
    pack: [["backend", "."], ["Frontend/dist", "dist"]],
    exclude: [".venv", "venv", "__pycache__", "tests", "data", "dist", "gtfs_data", ".env", "carpool_rides.json"],
    scanDir: null,
    cleanAfter: ["Frontend/dist"],
    serverFiles: [["server.sh", "raptor.sh"]],
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const HERE = path.join(ROOT, "scripts", "release");
const SSH_TARGET = process.env[CONFIG.sshEnv] || CONFIG.ssh;
const REMOTE_BASE = "deploy";   // ~/deploy on the server: this app's script(s) and incoming/
const SERVER_SCRIPT = `~/${REMOTE_BASE}/${CONFIG.app}.sh`;

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const valueOf = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

function sh(command, cwd = ROOT, env = process.env) {
    console.log(`> ${command}`);
    return execSync(command, {cwd, env, stdio: "inherit", encoding: "utf8"});
}
const out = (command, cwd = ROOT) => execSync(command, {cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}).trim();
const ssh = (remote) => execFileSync("ssh", [SSH_TARGET, remote], {stdio: "inherit"});
const step = (title) => console.log(`\n== ${title}`);
function fail(message) { console.error(`\n!! ${message}`); process.exit(1); }

// ---- server-only commands -------------------------------------------------------------
if (flag("--status")) { ssh(`bash ${SERVER_SCRIPT} status`); process.exit(0); }
if (flag("--rollback")) { ssh(`bash ${SERVER_SCRIPT} rollback`); process.exit(0); }
if (flag("--logs")) { ssh(`bash ${SERVER_SCRIPT} logs`); process.exit(0); }

const dryRun = flag("--dry-run");

// ---- 1. what is being released ----------------------------------------------------------
step(`Release ${CONFIG.app} from ${ROOT}`);
sh(`git fetch origin ${CONFIG.branch} --tags --quiet`);
const dirty = out("git status --porcelain");
if (dirty && !dryRun) fail(`working tree is not clean:\n${dirty}`);
const head = out("git rev-parse HEAD");
const upstream = out(`git rev-parse origin/${CONFIG.branch}`);
if (head !== upstream && !dryRun) fail(`HEAD ${head.slice(0, 8)} is not origin/${CONFIG.branch} ${upstream.slice(0, 8)}. Release only what is pushed to ${CONFIG.branch}.`);
if (dirty || head !== upstream) console.log(`   (dry run: tree is dirty or not origin/${CONFIG.branch}, continuing anyway)`);

const today = new Date().toLocaleDateString("en-CA", {timeZone: "America/Los_Angeles"}).replaceAll("-", ".");
const taken = out(`git tag --list "release/${CONFIG.app}/${today}-*"`).split("\n").filter(Boolean)
    .map((t) => Number(t.split("-").pop())).filter(Number.isFinite);
const id = `${today}-${taken.length ? Math.max(...taken) + 1 : 1}`;
console.log(`   release id ${id}, commit ${head.slice(0, 8)}`);

// ---- 2. checks and build -------------------------------------------------------------------
if (process.env.RELEASE_SKIP_CHECKS === "1") console.log("   checks skipped (RELEASE_SKIP_CHECKS=1)");
else { step("Checks"); for (const c of CONFIG.checks) sh(c); }
step("Build");
sh(CONFIG.build, ROOT, {...process.env, ...serverBuildEnv()});

// ---- 3. pack ---------------------------------------------------------------------------
step("Pack");
const outDir = path.join(os.tmpdir(), "az3-release");
const stage = path.join(outDir, `${CONFIG.app}-${id}`);
rmSync(stage, {recursive: true, force: true});
mkdirSync(stage, {recursive: true});
const skip = new Set(CONFIG.exclude || []);
for (const [item, target] of CONFIG.pack.map((e) => (Array.isArray(e) ? e : [e, e]))) {
    const from = path.join(ROOT, item);
    if (!existsSync(from)) fail(`${item} is missing in ${ROOT}`);
    cpSync(from, path.join(stage, target), {recursive: true, filter: (src) => src === from || !skip.has(path.basename(src))});
}
for (const leftover of CONFIG.cleanAfter) rmSync(path.join(ROOT, leftover), {recursive: true, force: true});
for (const [from, to] of CONFIG.stageFiles || []) cpSync(path.join(HERE, from), path.join(stage, to));
writeFileSync(path.join(stage, "RELEASE.json"), JSON.stringify({
    app: CONFIG.app, id, commit: head, branch: CONFIG.branch, builtAt: new Date().toISOString(), builtBy: os.userInfo().username,
}, null, 2) + "\n");

// ---- 4. production dependencies resolve everything the build requires ------------------
if (CONFIG.scanDir) {
    step("Check production dependencies (npm ci --omit=dev)");
    sh("npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error", stage);
    const missing = missingPackages(path.join(stage, CONFIG.scanDir), stage);
    rmSync(path.join(stage, "node_modules"), {recursive: true, force: true});
    if (missing.length) fail(`the build requires packages that are not in "dependencies":\n   ${missing.join("\n   ")}\nMove them from devDependencies (or add them), then release again.`);
    console.log("   every required package is a production dependency");
}

const tarball = path.join(outDir, `${CONFIG.app}-${id}.tgz`);
rmSync(tarball, {force: true});
sh(`tar -czf "${path.basename(tarball)}" -C "${CONFIG.app}-${id}" .`, outDir);
rmSync(stage, {recursive: true, force: true});
console.log(`   ${tarball} (${(statSync(tarball).size / 1048576).toFixed(1)} MB)`);

if (dryRun) {
    console.log(`\nDry run done. Nothing was tagged, uploaded or deployed. Package: ${tarball}`);
    process.exit(0);
}

// ---- 5. tag, upload, deploy ---------------------------------------------------------------
step("Tag");
sh(`git tag -a release/${CONFIG.app}/${id} -m "Release ${CONFIG.app} ${id}" ${head}`);
sh(`git push origin release/${CONFIG.app}/${id}`);

step(`Upload to ${SSH_TARGET}`);
execFileSync("ssh", [SSH_TARGET, `mkdir -p ~/${REMOTE_BASE}/incoming`], {stdio: "inherit"});
// A Windows checkout may hold these with CRLF endings, which bash on the server cannot run.
for (const [from, to] of CONFIG.serverFiles) {
    writeFileSync(path.join(outDir, to), readFileSync(path.join(HERE, from), "utf8").replace(/\r\n/g, "\n"));
}
execFileSync("scp", ["-q", tarball, ...CONFIG.serverFiles.map(([, to]) => path.join(outDir, to)),
    `${SSH_TARGET}:${REMOTE_BASE}/incoming/`], {stdio: "inherit"});

step("Deploy");
const extra = CONFIG.deployArgs ? CONFIG.deployArgs(valueOf) : "";
ssh(`mv -f ${CONFIG.serverFiles.map(([, to]) => `~/${REMOTE_BASE}/incoming/${to}`).join(" ")} ~/${REMOTE_BASE}/ && `
    + `bash ${SERVER_SCRIPT} deploy ${id} ${extra}`);
for (const [, to] of CONFIG.serverFiles) rmSync(path.join(outDir, to), {force: true});
rmSync(tarball, {force: true});
console.log(`\nReleased ${CONFIG.app} ${id}.`);

// ---- helpers -------------------------------------------------------------------------------
/** KEY=VALUE pairs from the app's build env file on the server ({} when the app has none). */
function serverBuildEnv() {
    if (!CONFIG.buildEnvFile) return {};
    let text;
    try {
        text = execFileSync("ssh", [SSH_TARGET, `cat ~/${CONFIG.buildEnvFile}`], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]});
    } catch {
        fail(`could not read ~/${CONFIG.buildEnvFile} on ${SSH_TARGET}; the build needs its production values`);
    }
    const env = {};
    for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
        if (m) env[m[1]] = m[2].trim().replace(/^(["'])(.*)\1$/, "$2");
    }
    console.log(`   build settings from the server: ${Object.keys(env).join(", ") || "(none)"}`);
    return env;
}

/** Bare package names that compiled code requires and that cannot be resolved from `fromDir`. */
function missingPackages(scanDir, fromDir) {
    const builtins = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));
    const names = new Set();
    const pattern = /require\(\s*["']([^"'.\/][^"']*)["']\s*\)/g;
    const walk = (dir) => {
        for (const entry of readdirSync(dir, {withFileTypes: true})) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith(".js")) {
                for (const m of readFileSync(full, "utf8").matchAll(pattern)) {
                    const spec = m[1];
                    const name = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
                    if (!builtins.has(name) && !builtins.has(spec)) names.add(name);
                }
            }
        }
    };
    walk(scanDir);
    const req = createRequire(path.join(fromDir, "noop.js"));
    return [...names].filter((name) => {
        try { req.resolve(`${name}/package.json`); return false; } catch { /* fall through */ }
        try { req.resolve(name); return false; } catch { return true; }
    }).sort();
}
