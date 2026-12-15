// One portable entry point. Detection and previews must never evaluate host code.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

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

export function detect(dir) {
    const files = filesIn(dir);
    const text = (name) => (files.has(name) ? read(dir, name) : '');
    const manifest = (name) => (files.has(name) ? json(dir, name) : {});
    const php = manifest('composer.json').require ?? {};
    const pkg = manifest('package.json');
    const js = { ...pkg.dependencies, ...pkg.devDependencies };
    const toml = text('pyproject.toml').replace(/#.*/g, '');
    const gradle = text('build.gradle') + '\n' + text('build.gradle.kts');
    const matches = {
        laravel: 'laravel/framework' in Object(php),
        symfony: 'symfony/framework-bundle' in Object(php),
        rails: /^\s*gem\s*(?:\(\s*)?['"]rails['"]/m.test(text('Gemfile')),
        django: files.has('manage.py') || /(?:^\s*django\s*=|['"]django(?:['"\s<>=!~;\[]))/im.test(toml),
        nestjs: '@nestjs/core' in js,
        adonis: '@adonisjs/core' in js,
        phoenix: /\{\s*:phoenix\s*,/.test(text('mix.exs').replace(/#.*/g, '')),
        go: files.has('go.mod'),
        dotnet: [...files].some((name) => /\.csproj$/i.test(name)),
        spring: /\borg\.springframework\.boot\b|spring-boot-starter/.test(
            text('pom.xml').replace(/<!--[\s\S]*?-->/g, '') + '\n' + gradle.replace(/\/\/.*/g, ''),
        ),
        wordpress: files.has('wp-config.php'),
    };
    return Object.keys(matches).filter((name) => matches[name]);
}
