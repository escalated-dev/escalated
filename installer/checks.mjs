import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { apply, detect, plan } from './escalated.mjs';

function project(t, files) {
    const dir = mkdtempSync(join(tmpdir(), 'escalated project '));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
    return dir;
}

const examples = [
    ['laravel', 'composer.json', '{"require":{"laravel/framework":"^12"}}'],
    ['symfony', 'composer.json', '{"require":{"symfony/framework-bundle":"*"}}'],
    ['rails', 'Gemfile', 'gem "rails", "~> 8"'],
    ['django', 'manage.py', 'from django.core.management import execute_from_command_line'],
    ['django', 'pyproject.toml', '[project]\ndependencies = ["Django>=5.2"]'],
    ['django', 'pyproject.toml', '[tool.poetry.dependencies]\ndjango = "^5"'],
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
        assert.match(stdout, /composer require escalated-dev\/escalated-laravel:1\.9\.26/);
        assert.match(stdout, /php artisan escalated:install/);
        assert.match(stdout, /0\.12\.14/);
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
        [['composer', 'require', 'escalated-dev/escalated-laravel:1.9.26']],
    );
    assert.match(cli(dir).stdout, /SAML.*phpseclib 3/);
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
    assert.match(stdout, /pnpm add @escalated-dev\/escalated@0\.12\.15/);
    assert.doesNotMatch(stdout, /php artisan escalated:install\r?\n/);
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
        'v1.2.19',
        'Verify commit 744562e5011ed3e1cd7ac90f544647e4399b5c3e',
        'npm run build',
        'npm pack',
        'escalated-nestjs-1.2.19.tgz',
        'EscalatedModule.forRoot',
    ],
    adonis: [
        'v0.7.17',
        'Verify commit f713ae7208ae62e21f81fc6238bcbbcc66e67860',
        'npm pack',
        'escalated-adonis-0.7.17.tgz',
        'node ace configure',
        'node ace migration:run',
    ],
    dotnet: [
        'v0.2.18',
        'Verify commit 8fbc230f8756a2c6893b06fb945d4083da4fd396',
        'dotnet pack',
        'NuGet.Config',
        'dotnet add package Escalated',
        'dotnet ef database update',
    ],
    spring: [
        'v0.2.17',
        'Verify commit effc3cf5bfe12855ad63b38cfad3b77e640b7d3d',
        'publishToMavenLocal',
        'dev.escalated:escalated-spring:0.2.17',
    ],
    django: ['escalated-django==0.8.5', 'INSTALLED_APPS', 'manage.py migrate escalated'],
    go: ['escalated-go@v0.2.18', 'migrations.Migrate'],
    rails: [
        'escalated-locale.gemspec',
        'v0.7.18',
        'bundle install',
        'rails generate escalated:install',
        'rails db:migrate',
    ],
    symfony: [
        'escalated-symfony.git',
        'escalated-symfony:0.3.16',
        'config/routes/escalated.yaml',
        'doctrine:migrations:migrate',
    ],
    phoenix: ['v0.3.2', 'mix deps.get', 'mix ecto.migrate'],
    wordpress: ['v1.6.17/escalated.zip', 'wp plugin activate escalated'],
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

test('refuses conflicting package managers before running anything', (t) => {
    const dir = project(t, { ...laravel, 'yarn.lock': '', 'bun.lock': '' });
    assert.match(cli(dir).stderr, /conflicting lockfiles/);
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

for (const ext of ['ps1', 'sh']) {
    test('install.' + ext + ' verifies the installer and forwards preview options', (t) => {
        const dir = project(t, laravel);
        const launcher = readFileSync(new URL('../install.' + ext, import.meta.url), 'utf8');
        const hash = createHash('sha256').update(readFileSync(entry)).digest('hex');
        assert.ok(launcher.includes(hash), 'Refresh the installer digest in both launchers');
        assert.ok(
            launcher.includes('https://raw.githubusercontent.com/escalated-dev/escalated/main/installer/escalated.mjs'),
        );
        if (ext !== (process.platform === 'win32' ? 'ps1' : 'sh')) return;
        const env = { ...process.env, FIXTURE: entry };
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
    assert.match(cli(dir).stderr, /unsupported packageManager/);
});

test('shows an Adonis runtime requirement before building', (t) => {
    const dir = project(t, { 'package.json': '{"dependencies":{"@adonisjs/core":"*"}}' });
    assert.match(cli(dir).stdout, /Node.js 24/);
});

test('keeps POM tokens separate across XML comments', (t) => {
    const dir = project(t, { 'pom.xml': '<name>spring-boot-<!-- Example -->starter</name>' });
    assert.deepEqual(detect(dir), []);
});
