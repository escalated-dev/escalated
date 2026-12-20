import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apply, detect, plan } from '../escalated.mjs';
import { hosts } from './hosts.mjs';

const key = process.argv[2];
assert(Object.hasOwn(hosts, key), 'Specify a supported framework');
const dir = mkdtempSync(join(tmpdir(), 'escalated-host-'));
const read = (file) => readFileSync(join(dir, file), 'utf8');
function write(file, text) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
}
function run(bin, ...args) {
    console.log('>', bin, ...args);
    execFileSync(bin, args, { cwd: dir, stdio: 'inherit' });
}

try {
    const host = hosts[key];
    const fixture = { dir, read, write, run };
    await host.setup(fixture);
    if (key !== 'wordpress' && !existsSync(join(dir, 'package.json'))) write('package.json', '{"private":true}');
    assert.deepEqual(detect(dir), [key]);
    const installer = fileURLToPath(new URL('../escalated.mjs', import.meta.url));
    const preview = execFileSync(process.execPath, [installer, '--dry-run'], { cwd: dir, encoding: 'utf8' });
    const steps = plan(dir, key);
    const manual = steps.filter((step) => step.manual).map((step) => step.label);
    for (const step of steps) assert(preview.includes(step.label), step.label);
    // Run proposed adapter fixes alongside the release jobs until the next tags are available.
    const candidate = process.env.HOST_CANDIDATE;
    if (candidate) {
        assert.match(candidate, /^[0-9a-f]{40}$/);
        if (key === 'rails') {
            const index = manual.findIndex((line) => line.includes('escalated-rails.git'));
            assert.match(manual[index], /tag: 'v0.7.18'/);
            manual[index] = manual[index].replace("tag: 'v0.7.18'", "ref: '" + candidate + "'");
        } else {
            assert(['dotnet', 'adonis'].includes(key));
            const { build } = steps.find((s) => s.build);
            const branch = build.clone.indexOf('--branch');
            assert(branch >= 0, 'Expected a tagged release clone');
            build.clone.splice(branch, 2, '--revision=' + candidate);
            build.commit = candidate;
        }
    }
    const commands = steps.filter((step) => !step.manual);
    async function next(command) {
        const step = commands.shift();
        assert(step, 'Missing installation step ' + command);
        const actual = step.build
            ? 'build'
            : step.download
              ? 'download'
              : step.write
                ? 'write ' + step.write.file
                : step.argv.join(' ');
        assert(actual === command || actual.startsWith(command + ' '), actual + ' instead of ' + command);
        console.log('Installer:', step.label);
        assert(await apply([step], dir, () => true));
    }
    const frontend = async () => {
        await next('npm install');
        const name = '@escalated-dev/escalated';
        const pkg = JSON.parse(read('node_modules/' + name + '/package.json'));
        assert.equal(pkg.name, name);
        assert(preview.includes(name + '@' + pkg.version));
    };
    await host.install({ ...fixture, next, frontend, manual });
    assert.deepEqual(
        commands.map((s) => s.label),
        [],
        'Unexercised installer commands',
    );
    console.log('Host smoke test passed:', key);
} finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
