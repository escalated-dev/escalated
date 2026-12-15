import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { detect } from './escalated.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';
import { apply, plan } from './escalated.mjs';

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
        assert.match(stdout, /composer require escalated-dev\/escalated-laravel:1\.9\.24/);
        assert.match(stdout, /php artisan escalated:install/);
        assert.match(stdout, /0\.12\.14/);
        assert.doesNotMatch(stdout, /php artisan migrate\b/);
        assert.match(stdout, /Preview/);
    }
    assert.deepEqual(readdirSync(dir), before);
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
    assert.match(stdout, /pnpm add @escalated-dev\/escalated@0.12.14/);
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
    nestjs: ['v1.2.18', 'npm run build', 'npm pack', 'escalated-nestjs-1.2.18.tgz', 'EscalatedModule.forRoot'],
    adonis: ['v0.7.16', 'npm pack', 'escalated-adonis-0.7.16.tgz', 'node ace configure', 'node ace migration:run'],
    dotnet: ['v0.2.17', 'dotnet pack', 'NuGet.Config', 'dotnet add package Escalated', 'dotnet ef database update'],
    spring: ['v0.2.16', 'publishToMavenLocal', 'dev.escalated:escalated-spring:0.2.16'],
    django: ['escalated-django==0.8.4', 'INSTALLED_APPS', 'manage.py migrate escalated'],
    go: ['escalated-go@v0.2.17', 'migrations.Migrate'],
    rails: [
        'escalated-locale.gemspec',
        'v0.7.17',
        'bundle install',
        'rails generate escalated:install',
        'rails db:migrate',
    ],
    symfony: [
        'escalated-symfony.git',
        'escalated-symfony:0.3.15',
        'config/routes/escalated.yaml',
        'doctrine:migrations:migrate',
    ],
    phoenix: ['v0.3.1', 'mix deps.get', 'mix ecto.migrate'],
    wordpress: ['v1.6.16/escalated.zip', 'wp plugin activate escalated'],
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
