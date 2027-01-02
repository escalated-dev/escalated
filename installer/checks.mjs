import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { symlinkSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { apply, detect, plan } from './escalated.mjs';
import { launcherPin } from './pin.mjs';

function project(t, files) {
    const dir = mkdtempSync(join(tmpdir(), 'escalated project '));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    writeFiles(dir, files);
    return dir;
}

function writeFiles(dir, files) {
    for (const [name, content] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, name)), { recursive: true });
        writeFileSync(join(dir, name), content);
    }
}

const examples = [
    ['laravel', 'composer.json', '{"require":{"laravel/framework":"^12"}}'],
    ['symfony', 'composer.json', '{"require":{"symfony/framework-bundle":"*"}}'],
    ['rails', 'Gemfile', 'gem "rails", "~> 8"'],
    ['django', 'manage.py', 'from django.core.management import execute_from_command_line'],
    ['django', 'pyproject.toml', '[project]\ndependencies = ["Django>=5.2"]'],
    ['django', 'pyproject.toml', '[tool.poetry.dependencies]\ndjango = "^5"'],
    [
        'django',
        'pyproject.toml',
        '[project]\nname = "support"\ndependencies = [\n  "psycopg[binary]>=3",\n  "Django[argon2] >=5.2",\n]',
    ],
    ['django', 'pyproject.toml', '[project.optional-dependencies]\nweb = ["django>=5.2"]'],
    ['django', 'pyproject.toml', '[dependency-groups]\ndev = ["Django"]'],
    ['django', 'pyproject.toml', '[tool.poetry.group.web.dependencies]\n"Django" = { version = "^5" }'],
    ['django', 'requirements.txt', '--index-url https://pypi.org/simple\nDjango>=5.2  # web framework\n'],
    ['django', 'requirements/base.txt', 'django==5.2.1\n'],
    ['django', 'Pipfile', '[packages]\ndjango = "*"'],
    ['nestjs', 'package.json', '{"dependencies":{"@nestjs/core":"^11"}}'],
    ['adonis', 'package.json', '{"dependencies":{"@adonisjs/core":"^6"}}'],
    ['phoenix', 'mix.exs', '{:phoenix, "~> 1.7"}'],
    ['go', 'go.mod', 'module example.test/support'],
    ['dotnet', 'Support.csproj', '<Project Sdk="Microsoft.NET.Sdk.Web"/>'],
    ['spring', 'pom.xml', '<groupId>org.springframework.boot</groupId>'],
    ['spring', 'build.gradle', "id 'org.springframework.boot'"],
    ['spring', 'build.gradle.kts', 'id("org.springframework.boot")'],
    ['wordpress', 'wp-config.php', '<?php exit;'],
];

for (const [framework, file, contents] of examples) {
    test('detects ' + framework + ' from ' + file, (t) => {
        assert.deepEqual(detect(project(t, { [file]: contents })), [framework]);
    });
}

test('leaves empty and unrelated projects alone', (t) => {
    assert.deepEqual(detect(project(t, {})), []);
    assert.deepEqual(
        detect(
            project(t, {
                'composer.json': '{"description":"laravel/framework"}',
                'package.json': '{"scripts":{"postinstall":"@nestjs/core"}}',
                Gemfile: '# gem "rails"',
                'mix.exs': '{:phoenix_html, "~> 3"}',
                'pyproject.toml': 'dependencies = ["django-extensions"]',
                'pom.xml': '<artifactId>spring-core</artifactId>',
            }),
        ),
        [],
    );
});

test('detects Django only from a real dependency entry', (t) => {
    for (const files of [
        { 'pyproject.toml': '[project]\nname = "tools"\nkeywords = ["django"]\nclassifiers = ["Framework :: Django"]' },
        { 'pyproject.toml': '[tool.isort]\nknown_third_party = ["django"]' },
        { 'pyproject.toml': '[tool.mypy]\nplugins = ["mypy_django_plugin.main"]\n[tool.django-stubs]\ndjango = "x"' },
        { 'pyproject.toml': '[project]\ndependencies = ["django-environ", "djangorestframework"]' },
        { 'pyproject.toml': '[project]\n# dependencies = ["django"]\ndependencies = []' },
        { 'requirements.txt': 'django-environ==0.11\n# django\n' },
        { Pipfile: '[requires]\ndjango = "5"' },
    ]) {
        assert.deepEqual(detect(project(t, files)), [], JSON.stringify(files));
    }
});

test('reports every match in mixed workspaces without guessing', (t) => {
    assert.deepEqual(
        detect(
            project(t, {
                'composer.json': '\ufeff{"require":{"laravel/framework":"*"}}',
                'package.json': '{"dependencies":{"@nestjs/core":"*"}}',
            }),
        ),
        ['laravel', 'nestjs'],
    );
});

test('reports malformed manifests without echoing project contents', (t) => {
    assert.throws(() => detect(project(t, { 'package.json': 'private data' })), /Invalid package.json/);
});

const entry = fileURLToPath(new URL('escalated.mjs', import.meta.url));
const laravel = { 'composer.json': '{"require":{"laravel/framework":"^12"}}', artisan: '', 'package.json': '{}' };

function cli(dir, ...args) {
    return spawnSync(process.execPath, [entry, ...args], { cwd: dir, encoding: 'utf8' });
}

test('Laravel previews the native setup once without touching the project', (t) => {
    const dir = project(t, laravel);
    const before = readdirSync(dir);
    for (const args of [[], ['--dry-run'], ['--framework', 'laravel', '--dry-run']]) {
        const { stdout, status } = cli(dir, ...args);
        assert.equal(status, 0);
        assert.match(stdout, /Escalated/);
        assert.match(stdout, /Laravel/);
        assert.match(stdout, /composer require escalated-dev\/escalated-laravel:\^1\.9\.29\.1/);
        assert.match(stdout, /php artisan escalated:install/);
        assert.match(stdout, /0\.12\.18/);
        assert.doesNotMatch(stdout, /php artisan migrate\b/);
        assert.match(stdout, /Preview/);
    }
    assert.deepEqual(readdirSync(dir), before);
});

test('keeps SAML optional when Laravel requires phpseclib 4', (t) => {
    const dir = project(t, {
        ...laravel,
        'composer.json': '{"require":{"laravel/framework":"^12","phpseclib/phpseclib":"^4.0"}}',
    });
    const steps = plan(dir, 'laravel');
    assert.deepEqual(
        steps.filter((s) => s.argv?.[0] === 'composer').map((s) => s.argv),
        [['composer', 'require', 'escalated-dev/escalated-laravel:^1.9.29.1']],
    );
    assert.match(cli(dir).stdout, /SAML.*phpseclib 3/);
});

test('requires Composer packages with a caret range so hosts receive patches', (t) => {
    const symfony = project(t, { 'composer.json': '{"require":{"symfony/framework-bundle":"^7"}}' });
    const required = (dir, key) => plan(dir, key).find((s) => s.argv?.[1] === 'require').argv[2];
    assert.equal(required(project(t, laravel), 'laravel'), 'escalated-dev/escalated-laravel:^1.9.29.1');
    assert.equal(required(symfony, 'symfony'), 'escalated-dev/escalated-symfony:^0.3.19');
});

test('passes caret version ranges to native commands unchanged', async (t) => {
    const dir = project(t, {});
    const windows = process.platform === 'win32';
    if (windows) {
        const code = "require('fs').writeFileSync('args.txt', process.argv.slice(1).join(' '))";
        writeFileSync(join(dir, 'probe.cmd'), '@"' + process.execPath + '" -e "' + code + '" %*\r\n');
    } else {
        writeFileSync(join(dir, 'probe'), '#!/bin/sh\nprintf "%s " "$@" > args.txt\n', { mode: 0o755 });
    }
    const path = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH');
    const saved = process.env[path];
    process.env[path] = dir + delimiter + saved;
    t.after(() => (process.env[path] = saved));
    const argv = ['probe', 'require', 'escalated-dev/escalated-laravel:^1.9.29.1'];
    assert.ok(await apply([{ argv, label: argv.join(' ') }], dir, () => true));
    assert.equal(
        readFileSync(join(dir, 'args.txt'), 'utf8').trim(),
        'require escalated-dev/escalated-laravel:^1.9.29.1',
    );
});

test('refuses unsupported, ambiguous or mismatched targets and unknown options', (t) => {
    const empty = project(t, {});
    assert.match(cli(empty).stderr, /existing app/);
    assert.deepEqual(readdirSync(empty), []);
    const dir = project(t, { ...laravel, 'go.mod': '' });
    for (const args of [[], ['--framework', 'rails'], ['--framework', 'laravel;echo'], ['--yes']]) {
        assert.notEqual(cli(dir, ...args).status, 0);
    }
    assert.equal(cli(dir, '--framework=laravel').status, 0);
});

test('does not run the npm-only Laravel setup in a pnpm project', (t) => {
    const { stdout } = cli(project(t, { ...laravel, 'pnpm-lock.yaml': '' }));
    assert.match(stdout, /pnpm add @escalated-dev\/escalated@0\.12\.18/);
    assert.doesNotMatch(stdout, /php artisan escalated:install\r?\n/);
});

function workspace(t, root, app) {
    const dir = project(t, root);
    mkdirSync(join(dir, '.git'));
    writeFiles(join(dir, 'apps', 'support'), app);
    return join(dir, 'apps', 'support');
}

test('uses the package manager of the workspace root in a monorepo', (t) => {
    for (const [root, pm] of [
        [{ 'pnpm-workspace.yaml': 'packages:\n  - apps/*\n' }, 'pnpm'],
        [{ 'package.json': '{"private":true}', 'pnpm-lock.yaml': '' }, 'pnpm'],
        [{ 'package.json': '{"private":true,"workspaces":["apps/*"]}', 'yarn.lock': '' }, 'yarn'],
        [{ 'package.json': '{"private":true,"packageManager":"yarn@4.5.0"}' }, 'yarn'],
        [{ 'package.json': '{"private":true}', 'bun.lock': '' }, 'bun'],
    ]) {
        const { stdout, status } = cli(workspace(t, root, laravel));
        assert.equal(status, 0);
        assert.match(stdout, new RegExp(pm + ' add @escalated-dev/escalated@0\\.12\\.18'), JSON.stringify(root));
        assert.doesNotMatch(stdout, /php artisan escalated:install\r?\n/, JSON.stringify(root));
    }
    const nest = workspace(
        t,
        { 'pnpm-workspace.yaml': '' },
        { 'package.json': '{"dependencies":{"@nestjs/core":"*"}}' },
    );
    assert.match(cli(nest).stdout, /pnpm add \.\/escalated-packages\/escalated-dev-escalated-nestjs-/);
});

test('uses the AdonisJS starter npm lock when pnpm only supplies build settings', (t) => {
    const files = {
        'package.json': '{"dependencies":{"@adonisjs/core":"*"}}',
        'package-lock.json': '{}',
        'pnpm-workspace.yaml': 'allowBuilds:\n  better-sqlite3: true\n  my-packages: true\n',
    };
    const preview = cli(project(t, files));
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /npm install @escalated-dev\/escalated@/);
    const workspaces = [
        'packages:\n  - apps/*\n',
        "{packages: ['apps/*']}\n",
        '  "packages":\n    - apps/*\n',
        "{overrides: {a: 'github:b/a#1'}, packages: ['apps/*']}\n",
        'catalog:\n  vue: ^3.5.0\n',
        '',
        '# packages\n',
        "  {packages: ['apps/*']}\n",
    ];
    for (const pnpm of [{ 'pnpm-lock.yaml': '' }, ...workspaces.map((yaml) => ({ 'pnpm-workspace.yaml': yaml }))]) {
        const conflicting = cli(project(t, { ...files, ...pnpm }));
        assert.notEqual(conflicting.status, 0);
        assert.match(conflicting.stderr, /conflicting lockfiles/);
    }
});

test('prefers the application lockfile and stays inside the repository', (t) => {
    const own = workspace(t, { 'pnpm-lock.yaml': '' }, { ...laravel, 'yarn.lock': '' });
    assert.match(cli(own).stdout, /yarn add @escalated-dev\/escalated/);
    const outer = project(t, { 'yarn.lock': '' });
    writeFiles(join(outer, 'repo'), laravel);
    mkdirSync(join(outer, 'repo', '.git'));
    assert.match(cli(join(outer, 'repo')).stdout, /php artisan escalated:install\r?\n/);
    const loose = project(t, { 'pnpm-lock.yaml': '' });
    writeFiles(join(loose, 'app'), laravel);
    assert.match(cli(join(loose, 'app')).stdout, /php artisan escalated:install\r?\n/);
});

test('asks before each action and stops on refusal or failure', async () => {
    const steps = [{ argv: ['first'] }, { manual: true }, { argv: ['last'] }];
    const ran = [];
    const answers = [true, false];
    assert.equal(
        await apply(
            steps,
            '.',
            () => answers.shift(),
            ([cmd]) => ran.push(cmd),
        ),
        false,
    );
    assert.deepEqual(ran, ['first']);
    await assert.rejects(
        apply(
            steps,
            '.',
            () => true,
            ([cmd]) => {
                throw Error(cmd);
            },
        ),
        /first/,
    );
});

const guides = {
    nestjs: [
        'v1.2.23',
        'Verify commit b7be712e7b73dbefbdd10d721ad0e8cb5c0d8acc',
        'npm run build',
        'npm pack',
        'escalated-nestjs-1.2.23.tgz',
        'EscalatedModule.forRoot',
    ],
    adonis: [
        'v0.7.22',
        'Verify commit 1fd84749d852e48dc82daa154b5730e0aa1ae61d',
        'npm pack',
        'escalated-adonis-0.7.22.tgz',
        'node ace configure',
        'node ace migration:run',
    ],
    dotnet: [
        'v0.2.22',
        'Verify commit 40572c63b8c216a31b5c5f16873accb74e7687d0',
        'dotnet pack',
        'NuGet.Config',
        'only from ./escalated-packages',
        'dotnet add package Escalated',
        'Microsoft.EntityFrameworkCore.Design 9.0.23',
        'dotnet-ef 9',
        'dotnet ef database update',
    ],
    spring: [
        'v0.2.21',
        'Verify commit e825a0ce25c1c447b4b07d6b41255230eb278ef0',
        'publishToMavenLocal',
        'dev.escalated:escalated-spring:0.2.21',
        'JavaMailSender',
        'spring.mail.host',
    ],
    django: ['escalated-django==0.8.9', 'INSTALLED_APPS', 'manage.py migrate escalated'],
    go: ['escalated-go@v0.2.22', 'migrations.Migrate'],
    rails: [
        'escalated-locale.gemspec',
        'v0.7.22',
        'bundle install',
        'rails generate escalated:install',
        'rails db:migrate',
    ],
    symfony: [
        'escalated-symfony.git',
        'escalated-symfony:^0.3.19',
        'config/routes/escalated.yaml',
        'doctrine:migrations:migrate',
    ],
    phoenix: ['v0.3.4', 'mix deps.get', 'mix ecto.migrate'],
    wordpress: [
        'v1.6.20/escalated.zip',
        'SHA-256 9e0901f413e141209a586799c7aa82c5f8bb46330c28bc62f1c5572d1a351911',
        'wp plugin install ./escalated-packages/escalated-wordpress-1.6.20.zip',
        'wp plugin activate escalated',
    ],
};

for (const [key, phrases] of Object.entries(guides)) {
    test(key + ' shows the release and setup in order', (t) => {
        const [, file, contents] = examples.find(([name]) => name === key);
        const { stdout, status } = cli(project(t, { [file]: contents }), '--dry-run');
        assert.equal(status, 0);
        let index = -1;
        for (const phrase of phrases) {
            assert.ok(stdout.indexOf(phrase) > index, phrase);
            index = stdout.indexOf(phrase);
        }
        assert.equal(stdout.includes('@escalated-dev/escalated'), key !== 'wordpress');
    });
}

test('rejects a moved source tag before any build and removes the checkout', async (t) => {
    const dir = project(t, { 'package.json': '{"dependencies":{"@nestjs/core":"11"}}' });
    const commands = [];
    let temp;
    await assert.rejects(
        apply(
            plan(dir, 'nestjs'),
            dir,
            () => true,
            (argv, cwd) => {
                commands.push(argv[0]);
                temp = cwd;
                return '0000000';
            },
        ),
        /commit/i,
    );
    assert.deepEqual(commands, ['git', 'git']);
    assert.notEqual(temp, dir);
    assert.throws(() => readdirSync(temp), { code: 'ENOENT' });
    assert.deepEqual(readdirSync(dir), ['package.json']);
});

test('respects an existing backend dependency and UI', (t) => {
    const dir = project(t, {
        'package.json': JSON.stringify({
            dependencies: {
                '@nestjs/core': '11',
                '@escalated-dev/escalated-nestjs': '*',
                '@escalated-dev/escalated': '*',
            },
        }),
    });
    assert.doesNotMatch(cli(dir).stdout, /git clone|npm install/);
});

for (const files of [{}, { 'config/escalated.php': '<?php return [];' }]) {
    test(
        'respects the UI under its short name in Laravel' + (files['config/escalated.php'] ? ', configured' : ''),
        (t) => {
            const dir = project(t, {
                artisan: '',
                'composer.json': '{"require":{"laravel/framework":"^12"}}',
                'package.json': '{"dependencies":{"escalated":"*"}}',
                ...files,
            });
            const { stdout } = cli(dir);
            assert.match(stdout, /existing escalated is/);
            assert.doesNotMatch(stdout, /npm install/);
        },
    );
}

for (const [framework, file, manifest, version, recovery] of [
    [
        'rails',
        'Gemfile',
        'gem "rails", "~> 8"\ngem "escalated", git: "https://github.com/escalated-dev/escalated-rails.git", tag: "v0.7.18"',
        '0.7.18',
        'bundle update escalated',
    ],
    [
        'adonis',
        'package.json',
        '{"dependencies":{"@adonisjs/core":"^7","@escalated-dev/escalated-adonis":"file:escalated-packages/escalated-dev-escalated-adonis-0.7.17.tgz"}}',
        '0.7.17',
        '@escalated-dev/escalated-adonis/helpers/user_id_column',
    ],
    [
        'dotnet',
        'Support.csproj',
        '<Project Sdk="Microsoft.NET.Sdk.Web"><ItemGroup><PackageReference Include="Escalated" Version="0.2.18" /></ItemGroup></Project>',
        '0.2.18',
        'host database',
    ],
]) {
    test(framework + ' checks a previous install before running commands', async (t) => {
        const dir = project(t, { [file]: manifest });
        const steps = plan(dir, framework);
        assert.ok(steps[0].manual && steps[0].label.includes(version), steps[0].label);
        assert.ok(steps[0].label.includes(recovery));
        assert.ok(cli(dir).stdout.includes(steps[0].label));
        assert.ok(!steps.some((step) => step.build));
        assert.equal(
            await apply(
                steps,
                dir,
                () => false,
                () => assert.fail('Ran a command'),
            ),
            false,
        );
        assert.equal(readFileSync(join(dir, file), 'utf8'), manifest);
    });
}

test('blocks only the JavaScript step when lockfiles conflict', (t) => {
    const stray = { 'yarn.lock': '', 'bun.lock': '' };
    const { stdout, status } = cli(project(t, { ...laravel, ...stray }));
    assert.equal(status, 0);
    assert.match(stdout, /composer require escalated-dev\/escalated-laravel/);
    assert.match(stdout, /Check: Resolve conflicting lockfiles.*@escalated-dev\/escalated@0\.12\.18/);
    assert.match(stdout, /php artisan escalated:install --config/);
    assert.doesNotMatch(stdout, /(npm|pnpm|yarn|bun) (add|install) /);
    assert.doesNotMatch(stdout, /php artisan escalated:install\r?\n/);
    const go = cli(project(t, { 'go.mod': 'module example.test/support', 'package.json': '{}', ...stray }));
    assert.equal(go.status, 0);
    assert.match(go.stdout, /go get github\.com\/escalated-dev\/escalated-go/);
});

test('refuses conflicting package managers for JavaScript backends', (t) => {
    const dir = project(t, {
        'package.json': '{"dependencies":{"@nestjs/core":"*"}}',
        'yarn.lock': '',
        'bun.lock': '',
    });
    assert.match(cli(dir).stderr, /conflicting lockfiles/);
});

const dotnet = { 'Support.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web"/>' };
const mapped = `<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <packageSources>
    <!-- <add key="other" value="https://example.test/v3/index.json" /> -->
    <add value='.\\escalated-packages\\' key='local' />
    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" />
  </packageSources>
  <packageSourceMapping>
    <packageSource key="nuget.org"><package pattern="*" /></packageSource>
    <packageSource key='local'>
      <package pattern="escalated" />
    </packageSource>
  </packageSourceMapping>
</configuration>`;

function dotnetActions(dir) {
    return plan(dir, 'dotnet').filter((s) => !s.manual || s.check);
}

test('maps the .NET package to the local build in a new NuGet.Config', async (t) => {
    const dir = project(t, dotnet);
    const steps = dotnetActions(dir);
    assert.deepEqual(
        steps.map((s) => (s.build ? 'build' : s.write ? 'write ' + s.write.file : s.argv.slice(0, 3).join(' '))),
        ['build', 'write NuGet.Config', 'dotnet add package', 'dotnet ef database'],
    );
    assert.ok(await apply([steps[1]], dir, () => true));
    const config = readFileSync(join(dir, 'NuGet.Config'), 'utf8');
    assert.match(config, /<packageSourceMapping>/);
    assert.match(config, /<package pattern="Escalated" \/>/);
    assert.ok(!dotnetActions(dir).some((s) => s.write || s.check), 'The written config should satisfy the check');
    await assert.rejects(
        apply([steps[1]], dir, () => true),
        /overwrite/,
    );
});

test('requires source mapping in an existing NuGet.Config before adding the .NET package', async (t) => {
    const unmapped =
        '<configuration><packageSources><add key="local" value="./escalated-packages" /></packageSources></configuration>';
    const both = mapped.replace('<package pattern="*" />', '<package pattern="*" /><package pattern="Escalated" />');
    for (const config of [unmapped, both]) {
        const dir = project(t, { ...dotnet, 'nuget.config': config });
        const steps = plan(dir, 'dotnet').filter((s) => !s.build);
        assert.match(steps.find((s) => s.check).label, /packageSourceMapping/);
        const ran = [];
        await assert.rejects(
            apply(
                steps,
                dir,
                () => true,
                (argv) => ran.push(argv.join(' ')),
            ),
            /NuGet.Config/,
        );
        assert.deepEqual(ran, []);
    }
    const dir = project(t, { ...dotnet, 'NuGet.Config': mapped });
    assert.ok(!dotnetActions(dir).some((s) => s.write || s.check));
    assert.ok(dotnetActions(dir).some((s) => s.argv?.join(' ') === 'dotnet add package Escalated --version 0.2.22'));
});

async function serve(t, body) {
    const server = createServer((req, res) => res.end(body));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    return 'http://127.0.0.1:' + server.address().port + '/escalated.zip';
}

test('verifies the pinned WordPress release digest before installing', async (t) => {
    const dir = project(t, { 'wp-config.php': '<?php exit;' });
    const steps = plan(dir, 'wordpress');
    const download = steps.find((s) => s.download);
    assert.match(download.download.sha256, /^[0-9a-f]{64}$/);
    const install = steps.find((s) => s.argv?.[1] === 'plugin' && s.argv[2] === 'install');
    assert.equal(install.argv[3], download.download.output);
    assert.ok(steps.indexOf(download) < steps.indexOf(install));

    const body = Buffer.from('release archive');
    const url = await serve(t, body);
    const output = './escalated-packages/escalated-wordpress-test.zip';
    const wrong = { download: { url, output, sha256: '0'.repeat(64) }, label: 'download' };
    await assert.rejects(
        apply([wrong], dir, () => true),
        /checksum/i,
    );
    assert.ok(!existsSync(join(dir, output)));
    const sha256 = createHash('sha256').update(body).digest('hex');
    assert.ok(await apply([{ download: { url, output, sha256 }, label: 'download' }], dir, () => true));
    assert.deepEqual(readFileSync(join(dir, output)), body);
});

test('does not repeat Laravel setup or install new packages on a configured app', (t) => {
    const dir = project(t, {
        ...laravel,
        'package.json': '{"dependencies":{"@escalated-dev/escalated":"0.12.14"}}',
        'composer.json': '{"require":{"laravel/framework":"*","escalated-dev/escalated-laravel":"*"}}',
    });
    mkdirSync(join(dir, 'config'));
    mkdirSync(join(dir, 'vendor/escalated-dev/escalated-laravel'), { recursive: true });
    writeFileSync(join(dir, 'config/escalated.php'), '');
    assert.ok(plan(dir, 'laravel').every((step) => step.manual));
});

test('keeps an existing package if the local build is repeated', async (t) => {
    const dir = project(t, { 'package.json': '{}' });
    const [step] = plan(dir, 'adonis');
    const run = (argv, cwd) => {
        if (argv[1] === 'rev-parse') return step.build.commit;
        if (argv[1] === 'pack') writeFileSync(join(cwd, step.build.artifact), 'build');
    };
    await apply([step], dir, () => true, run);
    await assert.rejects(
        apply([step], dir, () => true, run),
        /overwrite/,
    );
    assert.equal(readFileSync(join(dir, step.build.output), 'utf8'), 'build');
});

const git = (...args) => execFileSync('git', args, { cwd: dirname(entry) });

test('both launchers fetch the installer from the same merged commit with its digest', () => {
    const [sh, ps1] = ['sh', 'ps1'].map((ext) =>
        launcherPin(readFileSync(new URL('../install.' + ext, import.meta.url), 'utf8')),
    );
    assert.deepEqual(sh, ps1);
    assert.match(sh.url, /^https:\/\/raw\.githubusercontent\.com\/escalated-dev\/escalated\/[0-9a-f]{40}\//);
    let blob;
    try {
        blob = git('cat-file', 'blob', sh.commit + ':installer/escalated.mjs');
    } catch {
        assert.fail('Fetch the full history (git fetch --unshallow) to check the pinned commit ' + sh.commit);
    }
    assert.equal(createHash('sha256').update(blob).digest('hex'), sh.digest, 'Run node installer/pin.mjs');
    git('merge-base', '--is-ancestor', sh.commit, 'HEAD');
});

for (const ext of ['ps1', 'sh']) {
    test('install.' + ext + ' verifies the installer and forwards preview options', (t) => {
        const dir = project(t, laravel);
        const launcher = readFileSync(new URL('../install.' + ext, import.meta.url), 'utf8');
        const { commit, digest: hash } = launcherPin(launcher);
        if (ext !== (process.platform === 'win32' ? 'ps1' : 'sh')) return;
        const fixture = join(project(t, {}), 'escalated.mjs');
        writeFileSync(fixture, git('cat-file', 'blob', commit + ':installer/escalated.mjs'));
        const env = { ...process.env, FIXTURE: fixture };
        const run = (text) =>
            ext === 'ps1'
                ? spawnSync(
                      'powershell.exe',
                      [
                          '-NoProfile',
                          '-Command',
                          'function Invoke-WebRequest { param($Uri,$OutFile,[switch]$UseBasicParsing) Copy-Item -LiteralPath $env:FIXTURE -Destination $OutFile }; & { ' +
                              text +
                              '\n} --framework laravel --dry-run; if (!$?) {exit 1}',
                      ],
                      { cwd: dir, env, encoding: 'utf8' },
                  )
                : spawnSync(
                      'sh',
                      ['-c', 'curl() { cat "$FIXTURE"; }\n' + text, 'sh', '--framework', 'laravel', '--dry-run'],
                      { cwd: dir, env, encoding: 'utf8' },
                  );
        const preview = run(launcher);
        assert.equal(preview.status, 0, preview.stderr);
        assert.match(preview.stdout, /Laravel/);
        const corrupt = run(launcher.replace(hash, '0'.repeat(64)));
        assert.notEqual(corrupt.status, 0);
        assert.doesNotMatch(corrupt.stdout, /Laravel/);
    });
}

test('follows a symlinked launcher path such as a macOS temporary folder', (t) => {
    const dir = project(t, laravel);
    const alias = join(dir, 'tools');
    symlinkSync(dirname(entry), alias, 'junction');
    const result = spawnSync(process.execPath, [join(alias, 'escalated.mjs'), '--dry-run'], {
        cwd: dir,
        encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /composer require/);
});

test('explains how to finish the Laravel UI and scheduling in both installation paths', (t) => {
    for (const files of [laravel, { ...laravel, 'yarn.lock': '' }]) {
        const { stdout } = cli(project(t, files));
        assert.match(stdout, /Inertia/);
        assert.match(stdout, /schedule:run/);
    }
});

test('checks the package-manager declaration without passing project values to a shell', (t) => {
    const dir = project(t, { ...laravel, 'package.json': '{"packageManager":"yarn;echo@1"}' });
    const { stdout } = cli(dir);
    assert.match(stdout, /Check: Resolve conflicting lockfiles or an unsupported packageManager/);
    assert.ok(plan(dir, 'laravel').every((s) => !s.argv?.some((arg) => arg.includes('yarn'))));
    const nest = project(t, { 'package.json': '{"packageManager":"yarn;echo@1","dependencies":{"@nestjs/core":"*"}}' });
    assert.match(cli(nest).stderr, /unsupported packageManager/);
});

test('shows an Adonis runtime requirement before building', (t) => {
    const dir = project(t, { 'package.json': '{"dependencies":{"@adonisjs/core":"*"}}' });
    assert.match(cli(dir).stdout, /Node.js 24/);
});

test('keeps POM tokens separate across XML comments', (t) => {
    const dir = project(t, { 'pom.xml': '<name>spring-boot-<!-- Example -->starter</name>' });
    assert.deepEqual(detect(dir), []);
});
