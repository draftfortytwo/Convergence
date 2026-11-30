#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { tsImport } from 'tsx/esm/api';
import { buildManifest } from './schema.js';
import { createContent } from './server.js';
const HELP = `convergence <command> [--config convergence.config.ts]

  schema   Write convergence.schema.json, the file the editor reads to learn the site
  check    Validate every content file against the schema (run before build)

The config file's default export is the site from defineSite().`;
async function loadSite(configPath) {
    const abs = path.resolve(configPath);
    if (!fs.existsSync(abs))
        throw new Error(`No config at ${configPath}`);
    const mod = await tsImport(pathToFileURL(abs).href, import.meta.url);
    const site = (mod.default?.default ?? mod.default);
    if (!site?.blockMap)
        throw new Error(`${configPath} must default-export defineSite(...)`);
    return site;
}
async function main() {
    const args = process.argv.slice(2);
    const cmd = args[0];
    const ci = args.indexOf('--config');
    const config = ci >= 0 ? args[ci + 1] : 'convergence.config.ts';
    if (cmd === 'schema') {
        const site = await loadSite(config);
        const out = 'convergence.schema.json';
        fs.writeFileSync(out, JSON.stringify(buildManifest(site), null, 2) + '\n');
        console.log(`convergence: wrote ${out} (${site.blocks.length} blocks, ${Object.keys(site.globals).length} globals)`);
    }
    else if (cmd === 'check') {
        const site = await loadSite(config);
        const problems = createContent(site).check();
        // the committed manifest must match the code, or the editor works from a stale picture
        const manifest = JSON.stringify(buildManifest(site), null, 2) + '\n';
        if (!fs.existsSync('convergence.schema.json') || fs.readFileSync('convergence.schema.json', 'utf8') !== manifest) {
            problems.push('convergence.schema.json is out of date: run `convergence schema` and commit it');
        }
        if (problems.length) {
            console.error(problems.map(p => `✗ ${p}`).join('\n'));
            process.exit(1);
        }
        console.log('convergence: all content valid');
    }
    else {
        console.log(HELP);
        process.exit(cmd ? 1 : 0);
    }
}
main().catch(e => { console.error(`convergence: ${e.message}`); process.exit(1); });
