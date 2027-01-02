// Publishes one build of the package under each of its names.
//
//   npm run publish:names -- --dry-run
//
// npm cannot point one name at another, so each name is a package of its own.
// The files are packed once and only the name differs. A name that already has
// this version is skipped, so a failed run can be started again. Only the release
// workflow publishes, from the release's own tag; anywhere else this is a trial.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

const names = ['@escalated-dev/escalated', 'escalated'];
const registry = 'https://registry.npmjs.org/';
const trial = process.argv.includes('--dry-run');
if (!trial && process.env.GITHUB_EVENT_NAME !== 'release') throw new Error('Outside a release, add --dry-run.');

const npm = (args, options) => execFileSync(process.execPath, [process.env.npm_execpath, ...args], options);

async function published(name, version) {
    const response = await fetch(registry + encodeURIComponent(name), { cache: 'no-store' });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`The registry answered ${response.status} for ${name}.`);
    return (await response.json()).versions[version];
}

const dir = mkdtempSync(join(tmpdir(), 'escalated-publish-'));
try {
    npm(['pack', '--pack-destination', dir], { stdio: 'inherit' });
    const tarball = readdirSync(dir).find((file) => file.endsWith('.tgz'));
    execFileSync('tar', ['-xzf', tarball], { cwd: dir, stdio: 'inherit' });

    const manifest = join(dir, 'package', 'package.json');
    // npm adds the commit itself only when it publishes from a checkout.
    const contents = { ...JSON.parse(readFileSync(manifest, 'utf8')), gitHead: process.env.GITHUB_SHA };
    if (!trial && process.env.GITHUB_REF_NAME !== `v${contents.version}`) {
        throw new Error(`The release is ${process.env.GITHUB_REF_NAME}, but the package is ${contents.version}.`);
    }
    const existing = await Promise.all(names.map((name) => published(name, contents.version)));
    if (!trial && existing.some((found) => found && found.gitHead !== contents.gitHead)) {
        throw new Error(`${contents.version} was already published from another commit. Release a new version.`);
    }
    for (const [index, name] of names.entries()) {
        if (existing[index]) {
            console.log(`${name}@${contents.version} is already published.`);
            continue;
        }
        writeFileSync(manifest, JSON.stringify({ ...contents, name }, null, 2) + '\n');
        // The widget is built already, and the build tools are not in the package.
        npm(
            [
                'publish',
                join(dir, 'package'),
                '--ignore-scripts',
                '--access',
                'public',
                '--registry',
                registry,
                trial ? '--dry-run' : '--provenance',
            ],
            {
                stdio: 'inherit',
            },
        );
    }
} finally {
    rmSync(dir, { recursive: true, force: true });
}
