// Point both launchers at installer/escalated.mjs from a merged commit and embed its digest.
// Usage: node installer/pin.mjs [commit]   (defaults to HEAD; use a commit on main)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const launchers = ['../install.sh', '../install.ps1'].map((path) => new URL(path, import.meta.url));
const source =
    /https:\/\/raw\.githubusercontent\.com\/escalated-dev\/escalated\/([0-9a-f]{40})\/installer\/escalated\.mjs/;
const digest = /\b[0-9a-f]{64}\b/;

export function launcherPin(text) {
    const url = text.match(source);
    const hash = text.match(digest);
    if (!url || !hash) throw new Error('The launcher has no pinned installer URL and digest.');
    return { url: url[0], commit: url[1], digest: hash[0] };
}

function pin(ref) {
    const git = (...args) => execFileSync('git', args, { cwd: new URL('.', import.meta.url) });
    const commit = git('rev-parse', '--verify', ref + '^{commit}')
        .toString()
        .trim();
    // Hash the committed blob, which is exactly what raw.githubusercontent.com serves.
    const blob = git('cat-file', 'blob', commit + ':installer/escalated.mjs');
    const hash = createHash('sha256').update(blob).digest('hex');
    for (const file of launchers) {
        const text = readFileSync(file, 'utf8');
        const current = launcherPin(text);
        const url = current.url.replace(current.commit, commit);
        writeFileSync(file, text.replace(current.url, url).replace(current.digest, hash));
    }
    console.log('Launchers now fetch ' + commit + ' with SHA-256 ' + hash + '.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
    pin(process.argv[2] ?? 'HEAD');
}
