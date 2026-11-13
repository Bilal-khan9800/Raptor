#!/usr/bin/env node
// Runs backend/.venv's Python in backend/ with the given arguments, on Windows and Unix.
// Create the venv once: python3.12 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements.lock
import {spawnSync} from "node:child_process";
import {existsSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "backend");
const python = [path.join(backend, ".venv", "Scripts", "python.exe"), path.join(backend, ".venv", "bin", "python")]
    .find((p) => existsSync(p));
if (!python) {
    console.error("backend/.venv not found. Create it with Python 3.12 and install backend/requirements.lock (see README).");
    process.exit(1);
}
const r = spawnSync(python, process.argv.slice(2), {cwd: backend, stdio: "inherit"});
process.exit(r.status ?? 1);
