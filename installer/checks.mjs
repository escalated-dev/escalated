import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { detect } from './escalated.mjs';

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
    assert.deepEqual(detect(project(t, {
        'composer.json': '{"description":"laravel/framework"}',
        'package.json': '{"scripts":{"postinstall":"@nestjs/core"}}',
        Gemfile: '# gem "rails"',
        'mix.exs': '{:phoenix_html, "~> 3"}',
        'pyproject.toml': 'dependencies = ["django-extensions"]',
        'pom.xml': '<artifactId>spring-core</artifactId>',
    })), []);
});

test('reports every match in mixed workspaces without guessing', (t) => {
    assert.deepEqual(detect(project(t, {
        'composer.json': '\ufeff{"require":{"laravel/framework":"*"}}',
        'package.json': '{"dependencies":{"@nestjs/core":"*"}}',
    })), ['laravel', 'nestjs']);
});

test('reports malformed manifests without echoing project contents', (t) => {
    assert.throws(() => detect(project(t, { 'package.json': 'private data' })), /Invalid package.json/);
});
