// Publishes one build of the package under each of its names.
//
//   npm run publish:names -- [npm publish options]
//
// npm cannot point one name at another, so each name is a package of its own.
// The files are packed once and only the name differs. A name that already has
// this version is skipped, so a failed run can be started again.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const names = ['@escalated-dev/escalated', 'escalated'];

const options = process.argv.slice(2);
const npm = (args, how) =>
    execFileSync(process.execPath, [process.env.npm_execpath, ...args], { encoding: 'utf8', ...how });

function published(name, version) {
    try {
        return npm(['view', `${name}@${version}`, 'version', ...options], { stdio: 'pipe' }).trim() === version;
    } catch (error) {
        if (String(error.stderr).includes('E404')) return false;
        throw error;
    }
}

const dir = mkdtempSync(join(tmpdir(), 'escalated-publish-'));
try {
    npm(['pack', '--pack-destination', dir], { stdio: 'inherit' });
    const tarball = readdirSync(dir).find((file) => file.endsWith('.tgz'));
    execFileSync('tar', ['-xzf', tarball], { cwd: dir, stdio: 'inherit' });

    const manifest = join(dir, 'package', 'package.json');
    const contents = JSON.parse(readFileSync(manifest, 'utf8'));
    for (const name of names) {
        if (published(name, contents.version)) {
            console.log(`${name}@${contents.version} is already published.`);
            continue;
        }
        writeFileSync(manifest, JSON.stringify({ ...contents, name }, null, 2) + '\n');
        // The widget is built already, and the build tools are not in the package.
        npm(['publish', './package', '--ignore-scripts', ...options], { cwd: dir, stdio: 'inherit' });
    }
} finally {
    rmSync(dir, { recursive: true, force: true });
}
