import {
    constants,
    copyFileSync,
    existsSync,
    lstatSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    realpathSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import process from 'node:process';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
// One portable entry point. Detection and previews must never evaluate host code.

function filesIn(dir) {
    const names = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isFile());
    return new Set(names.map(({ name }) => name));
}

function read(dir, name) {
    const path = join(dir, name);
    if (statSync(path).size > 2 ** 22) throw new Error(name + ' is too large to inspect.');
    return readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
}

function json(dir, name) {
    const text = read(dir, name);
    try {
        const data = JSON.parse(text);
        if (data && typeof data === 'object' && !Array.isArray(data)) return data;
    } catch {
        // Parse errors can include private manifest content.
    }
    throw new Error('Invalid ' + name + '. Fix the manifest before installing.');
}

// A small TOML reader for dependency tables. It is not a general TOML parser.
function tomlTables(text) {
    let clean = '';
    let quote = '';
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quote) {
            if (c === '\\' && quote === '"') clean += c + (text[++i] ?? '');
            else {
                if (c === quote || c === '\n') quote = '';
                clean += c;
            }
        } else if (c === '#') {
            while (i + 1 < text.length && text[i + 1] !== '\n') i++;
        } else {
            if (c === '"' || c === "'") quote = c;
            clean += c;
        }
    }
    const tables = [];
    let name = '';
    let body = [];
    for (const line of clean.split(/\r?\n/)) {
        const header = line.match(/^\s*\[\[?([^[\]]+)\]\]?\s*$/);
        if (!header) {
            body.push(line);
            continue;
        }
        tables.push([name, body.join('\n')]);
        name = header[1]
            .split('.')
            .map((part) => part.trim().replace(/^["']|["']$/g, ''))
            .join('.')
            .toLowerCase();
        body = [];
    }
    tables.push([name, body.join('\n')]);
    return tables;
}

function tomlArray(body, key) {
    const start = new RegExp('^[ \\t]*["\']?' + key + '["\']?[ \\t]*=[ \\t]*\\[', 'm').exec(body);
    if (!start) return '';
    let depth = 1;
    let quote = '';
    for (let i = start.index + start[0].length; i < body.length; i++) {
        const c = body[i];
        if (quote) {
            if (c === '\\' && quote === '"') i++;
            else if (c === quote) quote = '';
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '[') depth++;
        else if (c === ']' && --depth === 0) return body.slice(start.index + start[0].length, i);
    }
    return '';
}

const tomlStrings = (text) => [...text.matchAll(/"((?:[^"\\\n]|\\.)*)"|'([^'\n]*)'/g)].map((m) => m[1] ?? m[2]);
const tomlKeys = (body) => [...body.matchAll(/^[ \t]*["']?([A-Za-z0-9][\w.-]*)["']?[ \t]*=/gm)].map((m) => m[1]);
const packageName = (spec) =>
    spec
        .trim()
        .match(/^[A-Za-z0-9][\w.-]*/)?.[0]
        .toLowerCase()
        .replace(/[-_.]+/g, '-');

function pythonDependencies(dir, files) {
    const names = [];
    for (const [table, body] of files.has('pyproject.toml') ? tomlTables(read(dir, 'pyproject.toml')) : []) {
        if (table === 'project') names.push(...tomlStrings(tomlArray(body, 'dependencies')).map(packageName));
        else if (table === 'project.optional-dependencies' || table === 'dependency-groups') {
            names.push(...tomlStrings(body).map(packageName));
        } else if (/^tool\.poetry\.(?:dependencies|dev-dependencies|group\.[^.]+\.dependencies)$/.test(table)) {
            names.push(...tomlKeys(body).map(packageName));
        } else {
            const nested = table.match(/^tool\.poetry\.(?:dependencies|group\.[^.]+\.dependencies)\.([^.]+)$/);
            if (nested) names.push(packageName(nested[1]));
        }
    }
    for (const [table, body] of files.has('Pipfile') ? tomlTables(read(dir, 'Pipfile')) : []) {
        if (table === 'packages' || table === 'dev-packages') names.push(...tomlKeys(body).map(packageName));
    }
    const requirements = (folder, list) =>
        [...list].filter(
            (name) => /^requirements[\w.-]*\.(?:txt|in)$/i.test(name) || (folder && /\.(?:txt|in)$/i.test(name)),
        );
    const sources = requirements('', files).map((name) => [dir, name]);
    const nested = join(dir, 'requirements');
    if (existsSync(nested) && statSync(nested).isDirectory()) {
        sources.push(...requirements('requirements', filesIn(nested)).map((name) => [nested, name]));
    }
    for (const [folder, name] of sources) {
        for (const line of read(folder, name).split(/\r?\n/)) {
            const spec = line.replace(/(?:^|\s)#.*/, '');
            if (!/^\s*-/.test(spec)) names.push(packageName(spec));
        }
    }
    return new Set(names.filter(Boolean));
}

export function detect(dir) {
    const files = filesIn(dir);
    const text = (name) => (files.has(name) ? read(dir, name) : '');
    const manifest = (name) => (files.has(name) ? json(dir, name) : {});
    const php = manifest('composer.json').require ?? {};
    const pkg = manifest('package.json');
    const js = { ...pkg.dependencies, ...pkg.devDependencies };
    const gradle = text('build.gradle') + '\n' + text('build.gradle.kts');
    const matches = {
        laravel: 'laravel/framework' in Object(php),
        symfony: 'symfony/framework-bundle' in Object(php),
        rails: /^\s*gem\s*(?:\(\s*)?['"]rails['"]/m.test(text('Gemfile')),
        django: files.has('manage.py') || pythonDependencies(dir, files).has('django'),
        nestjs: '@nestjs/core' in js,
        adonis: '@adonisjs/core' in js,
        phoenix: /\{\s*:phoenix\s*,/.test(text('mix.exs').replace(/#.*/g, '')),
        go: files.has('go.mod'),
        dotnet: [...files].some((name) => /\.csproj$/i.test(name)),
        spring: /\borg\.springframework\.boot\b|spring-boot-starter/.test(
            text('pom.xml')
                .split(/<!--[\s\S]*?-->/)
                .join(' ') +
                '\n' +
                gradle.replace(/\/\/.*/g, ''),
        ),
        wordpress: files.has('wp-config.php'),
    };
    return Object.keys(matches).filter((name) => matches[name]);
}

const ui = '@escalated-dev/escalated';
// Every release is published under both names. An app needs only one of them.
const installedUi = (deps) => [ui, 'escalated'].find((name) => Object.hasOwn(deps, name));
export const minimumUiVersion = '0.12.18';
const uiVersion = '0.12.18';
const names = {
    laravel: 'Laravel',
    symfony: 'Symfony',
    django: 'Django',
    go: 'Go',
    dotnet: '.NET',
    wordpress: 'WordPress',
    spring: 'Spring Boot',
    rails: 'Rails',
    phoenix: 'Phoenix',
    nestjs: 'NestJS',
    adonis: 'AdonisJS',
};

function logo() {
    const color = process.stdout.isTTY && !('NO_COLOR' in process.env);
    const paint = (n, s) => (color ? '\x1b[38;5;' + n + 'm' + s + '\x1b[0m' : s);
    const top = '   ' + paint(214, '/\\');
    const base = '  ' + paint(42, '/ ') + paint(99, ' \\');
    return [top, base, top + '     Escalated', base + '    Project installer'].join('\n');
}

const signatures = {
    npm: ['package-lock.json', 'npm-shrinkwrap.json'],
    pnpm: ['pnpm-lock.yaml'],
    yarn: ['yarn.lock'],
    bun: ['bun.lock', 'bun.lockb'],
};

const buildSettings = /^(allowBuilds|onlyBuiltDependencies|ignoredBuiltDependencies|neverBuiltDependencies)\s*:/;

function onlyBuildSettings(yaml) {
    const lines = yaml.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith('#'));
    // Indented lines and list items belong to the setting above them.
    return lines.length > 0 && lines.every((line, i) => buildSettings.test(line) || (i > 0 && /^(\s|-)/.test(line)));
}

function managerIn(files, pkg, where, dir) {
    const found = Object.keys(signatures).filter((key) => signatures[key].some((name) => files.has(name)));
    const workspace = files.has('pnpm-workspace.yaml');
    // Starters can ship one with only pnpm build settings alongside an npm lockfile.
    if (workspace && !found.includes('pnpm') && !onlyBuildSettings(read(dir, 'pnpm-workspace.yaml'))) {
        found.push('pnpm');
    }
    const declared = pkg.packageManager === undefined ? undefined : String(pkg.packageManager).split('@')[0];
    if (declared && !found.includes(declared)) found.push(declared);
    if (found.length > 1 || (declared && !Object.hasOwn(signatures, declared))) {
        throw new Error(
            'Resolve conflicting lockfiles or an unsupported packageManager in ' + join(where, 'package.json') + '.',
        );
    }
    return found[0] ?? (workspace ? 'pnpm' : undefined);
}

// Workspace members usually have no lockfile. Look up to the repository root, never outside it.
function manager(dir, files, pkg) {
    const own = managerIn(files, pkg, '.', dir);
    if (own) return own;
    const home = homedir();
    const parents = [];
    for (let here = dir; !existsSync(join(here, '.git'));) {
        const parent = dirname(here);
        if (parent === here || parent === home) return 'npm';
        parents.push((here = parent));
    }
    for (const parent of parents) {
        let names;
        try {
            names = filesIn(parent);
        } catch {
            return 'npm';
        }
        const where = relative(dir, parent);
        let root = {};
        if (names.has('package.json')) {
            try {
                root = json(parent, 'package.json');
            } catch {
                throw new Error('Fix the invalid ' + join(where, 'package.json') + ' in the workspace.');
            }
        }
        const found = managerIn(names, root, where, parent);
        if (found) return found;
    }
    return 'npm';
}

function command(...argv) {
    return { argv, label: argv.join(' ') };
}

function manual(label) {
    return { label, manual: true };
}

function frontend(ctx) {
    if (!ctx.files.has('package.json')) {
        return manual('In the Vue app, install ' + ui + '@' + uiVersion + ' and register the Inertia pages.');
    }
    const installed = installedUi(ctx.deps);
    if (installed) return manual('Verify that the existing ' + installed + ' is ' + minimumUiVersion + ' or later.');
    if (ctx.pmProblem) {
        return manual(ctx.pmProblem + ' Then add ' + ui + '@' + uiVersion + ' with the project package manager.');
    }
    return command(ctx.pm, ctx.pm === 'npm' ? 'install' : 'add', ui + '@' + uiVersion);
}

function laravelSteps(ctx) {
    const { files, dir, pm, deps } = ctx;
    if (!files.has('artisan')) throw new Error('Run from the Laravel application root containing artisan.');
    const backend = 'escalated-dev/escalated-laravel';
    const steps = [];
    if (!json(dir, 'composer.json').require?.[backend])
        steps.push(command('composer', 'require', backend + ':^1.9.29.1'));
    else if (!existsSync(join(dir, 'vendor', backend))) steps.push(command('composer', 'install'));

    if (existsSync(join(dir, 'config', 'escalated.php'))) {
        steps.push(frontend(ctx), manual('Escalated configuration exists. Review pending migrations and permissions.'));
    } else if (pm === 'npm' && files.has('package.json') && !installedUi(deps)) {
        steps.push({
            ...command('php', 'artisan', 'escalated:install'),
            detail: 'Publishes files, can change .env and the User model, runs npm and offers migrations and permission seeding. Review the database first.',
        });
    } else {
        // Artisan runs npm unconditionally. Preserve the host package manager and existing UI constraint.
        steps.push(
            frontend(ctx),
            command('php', 'artisan', 'escalated:install', '--config'),
            command('php', 'artisan', 'escalated:install', '--migrations'),
            manual('Review pending migrations and confirm the target database.'),
            command('php', 'artisan', 'migrate'),
            manual(
                'Seed permissions using Escalated\\Laravel\\Database\\Seeders\\PermissionSeeder. Configure Ticketable and HasTickets on the User model.',
            ),
        );
    }
    steps.push(
        manual(
            'Define escalated-admin and escalated-agent gates. Enable ESCALATED_SCHEDULE_AUTO_REGISTER=true and run php artisan schedule:run every minute.',
        ),
        manual(
            'Register the Vue 3 Inertia page resolver, include the Escalated sources in Tailwind, build assets and verify /support as a customer and as staff.',
        ),
    );
    return steps;
}

function symfonySteps(ctx) {
    const composer = json(ctx.dir, 'composer.json');
    const steps = [];
    const repo = 'https://github.com/escalated-dev/escalated-symfony.git';
    const key = 'escalated-dev/escalated-symfony';
    if (!composer.require?.[key]) {
        const sources = composer.repositories ?? {};
        if (!Object.values(sources).some((source) => source?.url === repo)) {
            if (Object.hasOwn(sources, 'escalated-symfony')) {
                throw new Error('Check the existing escalated-symfony Composer repository before continuing.');
            }
            steps.push(command('composer', 'config', 'repositories.escalated-symfony', 'vcs', repo));
        }
        steps.push(command('composer', 'require', key + ':^0.3.19'));
    }
    return [
        ...steps,
        frontend(ctx),
        manual(
            'Register Escalated\\Symfony\\EscalatedBundle in config/bundles.php and configure config/packages/escalated.yaml.',
        ),
        manual(
            'Import @EscalatedBundle/config/routes.yaml from config/routes/escalated.yaml. Check Doctrine migration paths and the target database.',
        ),
        command('php', 'bin/console', 'doctrine:migrations:migrate'),
        command('php', 'bin/console', 'escalated:doctor'),
    ];
}

function railsSteps(ctx) {
    const gemfile = read(ctx.dir, 'Gemfile');
    const installed = /^\s*gem\s*(?:\(\s*)?['"]escalated['"]/m.test(gemfile);
    const steps = [];
    if (installed) {
        steps.push(
            manual(
                'Check the Escalated version in Gemfile and Gemfile.lock. If using v0.7.18 or earlier, stop and update the Gemfile tag to v0.7.19 or later. If the next step adds escalated-locale, do that first. Then run bundle update escalated, or bundle install when Gemfile.lock does not list it yet, before generating or running migrations.',
            ),
        );
    }
    if (!/^\s*gem\s*(?:\(\s*)?['"]escalated-locale['"]/m.test(gemfile)) {
        steps.push(
            manual(
                "In Gemfile add gem 'escalated-locale', git: 'https://github.com/escalated-dev/escalated-locale.git', glob: 'packages/rubygems/escalated-locale.gemspec', ref: '613c3dfac6b5c9671492659397c7086d81eaeb17'",
            ),
        );
    }
    if (!installed)
        steps.push(
            manual(
                "In Gemfile add gem 'escalated', git: 'https://github.com/escalated-dev/escalated-rails.git', tag: 'v0.7.22'",
            ),
        );
    steps.push(command('bundle', 'install'), frontend(ctx));
    if (!existsSync(join(ctx.dir, 'config/initializers/escalated.rb'))) {
        steps.push(command('bundle', 'exec', 'rails', 'generate', 'escalated:install'));
    }
    return [
        ...steps,
        manual('Review the engine mount, user roles, pending migrations and database.'),
        command('bundle', 'exec', 'rails', 'db:migrate'),
        command('bundle', 'exec', 'rails', 'escalated:doctor'),
    ];
}

function djangoSteps(ctx) {
    const python = process.platform === 'win32' ? 'python' : 'python3';
    return [
        manual(
            'Use the application virtual environment with Python 3.10+ and Django 5.2+. Record escalated-django==0.8.9 in project dependencies.',
        ),
        command(python, '-m', 'pip', 'install', 'escalated-django==0.8.9'),
        frontend(ctx),
        manual(
            'Add django.contrib.contenttypes, inertia and escalated to INSTALLED_APPS. Include path("support/", include("escalated.urls")) and check the database.',
        ),
        ctx.files.has('manage.py')
            ? command(python, 'manage.py', 'migrate', 'escalated')
            : manual('Run python manage.py migrate escalated from the directory containing manage.py.'),
    ];
}

const wordpressRelease = ['1.6.20', '9e0901f413e141209a586799c7aa82c5f8bb46330c28bc62f1c5572d1a351911'];

function wordpressSteps(ctx) {
    const [version, sha256] = wordpressRelease;
    const url = 'https://github.com/escalated-dev/escalated-wordpress/releases/download/v' + version + '/escalated.zip';
    const output = './' + packages + '/escalated-wordpress-' + version + '.zip';
    const steps = existsSync(join(ctx.dir, 'wp-content/plugins/escalated'))
        ? [manual('Review the existing Escalated plugin version and activation status.')]
        : [
              manual('Back up the site.'),
              {
                  label:
                      'Download ' +
                      url +
                      '\n   Verify SHA-256 ' +
                      sha256 +
                      '\n   Save ' +
                      output +
                      '. Without WP-CLI, upload this ZIP in Plugins and activate it manually.',
                  download: { url, sha256, output },
              },
              command('wp', 'plugin', 'install', output),
              command('wp', 'plugin', 'activate', 'escalated'),
          ];
    return [
        ...steps,
        manual('Configure departments and SLA policies in wp-admin under Escalated and schedule WP-Cron every minute.'),
    ];
}

const releases = {
    nestjs: ['1.2.23', 'b7be712e7b73dbefbdd10d721ad0e8cb5c0d8acc'],
    adonis: ['0.7.22', '1fd84749d852e48dc82daa154b5730e0aa1ae61d'],
    dotnet: ['0.2.22', '40572c63b8c216a31b5c5f16873accb74e7687d0'],
    spring: ['0.2.21', 'e825a0ce25c1c447b4b07d6b41255230eb278ef0'],
};

const packages = 'escalated-packages';
const requirements = {
    laravel:
        'Laravel 11.39+, 12 or 13, Composer and PHP 8.2+ (8.3+ for Laravel 13). Optional SAML requires onelogin/php-saml ^4.3 and phpseclib 3',
    symfony:
        'Symfony 6.4 or 7.x, PHP 8.2+, Composer and Doctrine Migrations. For the UI configure an Inertia bundle such as rompetomp/inertia-bundle',
    nestjs: 'Node.js 22+, npm, Git, NestJS 11 and TypeORM 0.3',
    adonis: 'Node.js 24+, npm and Git',
    rails: 'Ruby 3.2+, Rails 8+, Bundler and Git',
    dotnet: '.NET SDK 8+, Git and EF Core tools',
    spring: 'Java 17+, Spring Boot 4.2 and Git',
    wordpress: 'WP-CLI for automatic installation',
};

function buildStep(key, commands, artifact) {
    const [version, commit] = releases[key];
    const url = 'https://github.com/escalated-dev/escalated-' + key + '.git';
    const clone = ['git', 'clone', '--depth', '1', '--branch', 'v' + version, url, '.'];
    const output = artifact && './' + packages + '/' + basename(artifact);
    const label =
        'Build in a temporary directory:\n   ' +
        clone.join(' ') +
        '\n   Verify commit ' +
        commit +
        commands.map((argv) => '\n   ' + argv.join(' ')).join('') +
        (output
            ? '\n   Save ' + output + ' for local installs. Keep it with the project.'
            : '\n   This writes to your local Maven cache.');
    return { label, build: { clone, commit, commands, artifact, output } };
}

function checkOutput(dir, output) {
    const folder = join(dir, packages);
    if (existsSync(folder) && !lstatSync(folder).isDirectory())
        throw new Error('Expected a local directory at ' + packages);
    if (existsSync(join(dir, output)))
        throw new Error('Refusing to overwrite ' + output + '. Review the existing package.');
}

async function downloadPackage({ url, sha256, output }, dir) {
    checkOutput(dir, output);
    const response = await fetch(url);
    if (!response.ok) throw new Error('Download failed with HTTP ' + response.status + '. Nothing was saved.');
    const body = Buffer.from(await response.arrayBuffer());
    if (createHash('sha256').update(body).digest('hex') !== sha256) {
        throw new Error('Checksum mismatch for ' + basename(output) + '. Nothing was saved.');
    }
    mkdirSync(join(dir, packages), { recursive: true });
    writeFileSync(join(dir, output), body, { flag: 'wx' });
}

function writeProjectFile({ file, content }, dir) {
    if (existsSync(join(dir, file))) throw new Error('Refusing to overwrite ' + file + '. Review the existing file.');
    writeFileSync(join(dir, file), content, { flag: 'wx' });
}

async function buildPackage({ clone, commit, commands, artifact, output }, dir, run) {
    if (output) checkOutput(dir, output);
    const temp = mkdtempSync(join(tmpdir(), 'escalated-build-'));
    try {
        await run(clone, temp);
        const actual = await run(['git', 'rev-parse', 'HEAD'], temp, true);
        if (actual !== commit) throw new Error('Unexpected release commit. Stopping before build.');
        for (const argv of commands) await run(argv, temp);
        if (output) {
            mkdirSync(join(dir, packages), { recursive: true });
            copyFileSync(join(temp, artifact), join(dir, output), constants.COPYFILE_EXCL);
        }
    } finally {
        rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
    }
}

function nodeSteps(ctx, key) {
    const backend = ui + '-' + key;
    const steps = [];
    if (!ctx.deps[backend]) {
        const file = 'escalated-dev-escalated-' + key + '-' + releases[key][0] + '.tgz';
        const build = buildStep(
            key,
            [
                ['npm', 'ci'],
                ['npm', 'run', 'build'],
                ['npm', 'pack', '--silent'],
            ],
            file,
        );
        steps.push(build, command(ctx.pm, ctx.pm === 'npm' ? 'install' : 'add', build.build.output));
    } else if (key === 'adonis') {
        steps.push(
            manual(
                'Check the installed AdonisJS adapter. If using 0.7.17 or earlier, stop and update to 0.7.18 or later before configuring. ' +
                    'In previously copied migrations, replace ../../src/helpers/user_id_column.js with @escalated-dev/escalated-adonis/helpers/user_id_column.',
            ),
        );
    }
    steps.push(frontend(ctx));
    if (key === 'nestjs')
        return [
            ...steps,
            manual(
                'Register EscalatedModule.forRoot() with adminGuard, agentGuard and customerGuard. Review TypeORM migrations, scheduling and ui.enabled.',
            ),
        ];
    return [
        ...steps,
        command('node', 'ace', 'configure', backend),
        manual('Review the generated config, authorization callbacks, scheduler and database.'),
        command('node', 'ace', 'migration:run'),
        command('node', 'ace', 'escalated:doctor'),
    ];
}

const nugetConfig = `<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <packageSources>
    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" protocolVersion="3" />
    <add key="escalated" value="./${packages}" />
  </packageSources>
  <packageSourceMapping>
    <packageSource key="nuget.org">
      <package pattern="*" />
    </packageSource>
    <packageSource key="escalated">
      <package pattern="Escalated" />
    </packageSource>
  </packageSourceMapping>
</configuration>
`;

// True when every source that claims the exact Escalated ID is the local build folder.
function nugetMapsEscalated(text) {
    const xml = text.replace(/<!--[\s\S]*?-->/g, ' ');
    const attributes = (tag) =>
        Object.fromEntries(
            [...tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [
                m[1].toLowerCase(),
                m[2] ?? m[3],
            ]),
        );
    const section = (name) =>
        xml.match(new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)</' + name + '\\s*>', 'i'))?.[1] ?? '';
    const local = new Set(
        [...section('packageSources').matchAll(/<add\b[^>]*>/gi)]
            .map((m) => attributes(m[0]))
            .filter((a) => new RegExp('^(?:\\.[\\\\/])?' + packages + '[\\\\/]?$', 'i').test(a.value ?? ''))
            .map((a) => a.key?.toLowerCase()),
    );
    const owners = [
        ...section('packageSourceMapping')
            .replace(/<packageSource\b[^>]*\/>/gi, '')
            .matchAll(/<packageSource\b([^>]*)>([\s\S]*?)<\/packageSource\s*>/gi),
    ]
        .filter(([, , body]) =>
            [...body.matchAll(/<package\b[^>]*>/gi)].some(
                (p) => attributes(p[0]).pattern?.toLowerCase() === 'escalated',
            ),
        )
        .map(([, tag]) => attributes(tag).key?.toLowerCase());
    return owners.length > 0 && owners.every((key) => local.has(key));
}

function dotnetSteps(ctx) {
    const projects = [...ctx.files].filter((name) => /\.csproj$/i.test(name));
    if (projects.length !== 1) throw new Error('Run from a directory with a single .csproj.');
    const steps = [];
    const [version] = releases.dotnet;
    if (!/PackageReference\s+Include\s*=\s*["']Escalated["']/i.test(read(ctx.dir, projects[0]))) {
        steps.push(
            buildStep(
                'dotnet',
                [['dotnet', 'pack', 'src/Escalated/Escalated.csproj', '-c', 'Release', '-o', 'packages']],
                'packages/Escalated.' + version + '.nupkg',
            ),
        );
        // The Escalated ID is not reserved on nuget.org, so restore must never look for it there.
        const configs = [...ctx.files].filter((name) => /^nuget\.config$/i.test(name));
        if (configs.length > 1) throw new Error('Keep a single NuGet.Config in the project directory.');
        if (!configs.length) {
            steps.push({
                label:
                    'Create NuGet.Config so restore takes the Escalated package only from ./' +
                    packages +
                    ' and other packages from nuget.org. Map any other package sources you use.',
                write: { file: 'NuGet.Config', content: nugetConfig },
            });
        } else if (!nugetMapsEscalated(read(ctx.dir, configs[0]))) {
            steps.push({
                ...manual(
                    'In ' +
                        configs[0] +
                        ' add <add key="escalated" value="./' +
                        packages +
                        '" /> to packageSources and <packageSource key="escalated"><package pattern="Escalated" /></packageSource> to packageSourceMapping, so restore takes the Escalated package only from ./' +
                        packages +
                        '. Map your other sources too, for example nuget.org to *.',
                ),
                check(dir) {
                    if (!nugetMapsEscalated(read(dir, configs[0]))) {
                        throw new Error(
                            'Map the Escalated package only to ./' + packages + ' in NuGet.Config before adding it.',
                        );
                    }
                },
            });
        }
        steps.push(command('dotnet', 'add', 'package', 'Escalated', '--version', version));
    } else {
        steps.push(
            manual(
                'Check the installed Escalated package. Version 0.2.18 and earlier can migrate a temporary database. ' +
                    'If affected, stop and upgrade to 0.2.19 or later before continuing. Verify the connection and tables in the host database. ' +
                    'If EnsureCreated() made the tables, start the app once with MigrateEscalatedDatabaseAsync() before using dotnet ef.',
            ),
        );
    }
    return [
        ...steps,
        frontend(ctx),
        manual(
            'Reference Microsoft.EntityFrameworkCore.Design 9.0.23 in the startup project and check that dotnet-ef 9 is installed. ' +
                'Register AddEscalated and MapEscalated in Program.cs. Review authorization, database provider and connection string.',
        ),
        command('dotnet', 'ef', 'database', 'update', '--context', 'EscalatedDbContext'),
    ];
}

function springSteps(ctx) {
    const coordinate = 'dev.escalated:escalated-spring:' + releases.spring[0];
    return [
        buildStep('spring', [[process.platform === 'win32' ? 'gradlew.bat' : './gradlew', 'publishToMavenLocal']]),
        manual(
            ctx.files.has('pom.xml')
                ? 'Add the Maven dependency ' + coordinate + ' in pom.xml.'
                : 'Add mavenLocal() to repositories and implementation("' + coordinate + '") to dependencies.',
        ),
        frontend(ctx),
        manual(
            'Provide a JavaMailSender bean or configure spring.mail.host with the mail starter. ' +
                'Configure authentication, review the database and enable escalated.enabled and escalated.ui.enabled before startup.',
        ),
    ];
}

export function plan(dir, framework) {
    const files = filesIn(dir);
    const pkg = files.has('package.json') ? json(dir, 'package.json') : {};
    if (framework === 'wordpress') return wordpressSteps({ dir });
    const ctx = { dir, files, deps: { ...pkg.optionalDependencies, ...pkg.dependencies, ...pkg.devDependencies } };
    try {
        ctx.pm = manager(dir, files, pkg);
    } catch (error) {
        // JavaScript backends need the package manager. Elsewhere only the UI step waits for a fix.
        if (framework === 'nestjs' || framework === 'adonis') throw error;
        ctx.pmProblem = error.message;
    }
    if (framework === 'nestjs' || framework === 'adonis') return nodeSteps(ctx, framework);
    if (framework === 'dotnet') return dotnetSteps(ctx);
    if (framework === 'spring') return springSteps(ctx);
    if (framework === 'laravel') return laravelSteps(ctx);
    if (framework === 'symfony') return symfonySteps(ctx);
    if (framework === 'django') return djangoSteps(ctx);
    if (framework === 'rails') return railsSteps(ctx);
    if (framework === 'go')
        return [
            manual('Check Go 1.26.9+ and the host database driver.'),
            command('go', 'get', 'github.com/escalated-dev/escalated-go@v0.2.22'),
            frontend(ctx),
            manual(
                'Review the target database. Call migrations.Migrate(db, "escalated_") or MigrateSQLite for SQLite, then mount the router with authentication and staff guards.',
            ),
        ];
    if (framework === 'phoenix')
        return [
            manual(
                'Use Elixir 1.18+ and OTP 26+. Check or add this dependency in mix.exs: {:escalated, git: "https://github.com/escalated-dev/escalated-phoenix.git", tag: "v0.3.4"}',
            ),
            command('mix', 'deps.get'),
            frontend(ctx),
            manual(
                'Configure the support repo. Substitute its name in mix ecto.migrate -r MyApp.SupportRepo --migrations-path deps/escalated/priv/repo/migrations',
            ),
            manual(
                'Use Escalated.Router with your authenticated pipelines and supervise Escalated.Scheduler after the repo.',
            ),
            command('mix', 'escalated.doctor'),
        ];
    throw new Error('No install plan for this framework.');
}

function execute(argv, dir, capture = false) {
    // Windows package managers use .cmd and .bat shims. Only fixed command tokens may reach cmd.exe.
    if (!argv.every((arg) => /^[a-zA-Z0-9@_./:=+^-]+$/.test(arg))) throw new Error('Invalid command argument.');
    const windows = process.platform === 'win32';
    // cmd.exe drops a caret outside quotes, and again inside batch shims, so quote version ranges.
    const line = argv.map((arg) => (arg.includes('^') ? '"' + arg + '"' : arg)).join(' ');
    const result = spawnSync(
        windows ? 'cmd.exe' : argv[0],
        windows ? ['/d', '/s', '/c', '"' + line + '"'] : argv.slice(1),
        {
            cwd: dir,
            encoding: 'utf8',
            stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
            windowsVerbatimArguments: windows,
        },
    );
    if (result.error || result.status !== 0) {
        throw new Error(argv[0] + ' failed. Check the output and prerequisites before continuing.');
    }
    if (capture) return result.stdout.trim();
}

async function confirm(prompt) {
    const input = createInterface({ input: process.stdin, output: process.stdout });
    try {
        return /^y(es)?$/i.test((await input.question(prompt + ' [y/N] ')).trim());
    } finally {
        input.close();
    }
}

export async function apply(steps, dir, ask = confirm, run = execute) {
    for (const step of steps) {
        const prompt = step.manual ? 'Completed this step? ' : 'Run this step? ';
        if (!(await ask(prompt + step.label))) return false;
        if (step.build) await buildPackage(step.build, dir, run);
        else if (step.download) await downloadPackage(step.download, dir);
        else if (step.write) writeProjectFile(step.write, dir);
        else if (step.manual) step.check?.(dir);
        else await run(step.argv, dir);
    }
    return true;
}

async function main() {
    const { values } = parseArgs({
        options: {
            'dry-run': { type: 'boolean' },
            framework: { type: 'string' },
            help: { type: 'boolean', short: 'h' },
        },
    });
    console.log(logo());
    if (values.help) {
        console.log('Run in an existing app. Options: --dry-run, --framework <name>, --help');
        console.log(Object.keys(names).join(', '));
        return;
    }
    const dir = process.cwd();
    const matches = detect(dir);
    if (!matches.length) throw new Error('Run from the root of an existing app. No supported project was detected.');
    const key = values.framework ?? (matches.length === 1 ? matches[0] : undefined);
    if (!matches.includes(key)) throw new Error('Choose a detected app with --framework: ' + matches.join(', '));
    const steps = plan(dir, key);
    console.log('\n' + names[key] + '  ·  ' + JSON.stringify(dir));
    if (requirements[key]) console.log('Requires ' + requirements[key] + '.');
    if (key !== 'wordpress')
        console.log('Requires the shared UI (' + ui + ' or escalated) ' + minimumUiVersion + ' or later.');
    console.log('Guide: https://github.com/escalated-dev/escalated-' + key + '#readme\n');
    steps.forEach((step, i) => {
        console.log(i + 1 + '. ' + (step.manual ? 'Check: ' : '') + step.label);
        if (step.detail) console.log('   ' + step.detail);
    });
    if (values['dry-run'] || !process.stdin.isTTY || !process.stdout.isTTY) {
        console.log('\nPreview only. Run in an interactive terminal to apply each step.');
        return;
    }
    console.log('\nReview the plan and back up your project and database. Commands can run project scripts.');
    const done = await apply(steps, dir);
    console.log(
        done ? 'Checklist complete. Test the application before deploying.' : 'Stopped. Earlier changes are kept.',
    );
}

if (
    process.argv[1] &&
    existsSync(process.argv[1]) &&
    import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
    main().catch((error) => {
        console.error('Escalated: ' + error.message);
        process.exitCode = 1;
    });
}
