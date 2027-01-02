import { minimumUiVersion, plan } from '../escalated.mjs';
import assert from 'node:assert/strict';
import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { hostDb, nodeHosts } from './node.mjs';
import { compiledHosts } from './compiled.mjs';

// Use a fresh copy of the tagged demo's host wiring, without its local package mount.
function demo({ dir, run }, name, version) {
    assert.match(version, /^\d+\.\d+\.\d+$/);
    run(
        'git',
        'clone',
        '--depth=1',
        '-b',
        'v' + version,
        'https://github.com/escalated-dev/escalated-' + name + '.git',
        '.adapter',
    );
    cpSync(join(dir, '.adapter/docker/host-app'), dir, { recursive: true });
}

export const hosts = {
    ...nodeHosts,
    ...compiledHosts,
    laravel: {
        setup({ run }) {
            run('composer', 'create-project', '--no-interaction', 'laravel/laravel', '.', '12.*');
        },
        async install({ dir, read, run, next }) {
            await next('composer require');
            await next('php artisan escalated:install');
            assert(existsSync(join(dir, 'config/escalated.php')));
            run('php', 'artisan', 'migrate', '--no-interaction');
            run('php', 'artisan', 'db:table', 'escalated_tickets');
            const installed = ['escalated', '@escalated-dev/escalated'].filter((name) =>
                existsSync(join(dir, 'node_modules', name, 'package.json')),
            );
            assert.equal(installed.length, 1, 'UI packages: ' + installed);
            const { version } = JSON.parse(read('node_modules/' + installed[0] + '/package.json'));
            assert.match(version, /^\d+\.\d+\.\d+$/);
            assert(version.localeCompare(minimumUiVersion, 'en', { numeric: true }) >= 0, 'UI ' + version);
        },
    },
    django: {
        setup({ run }) {
            run('python3', '-m', 'pip', 'install', 'Django>=5.2,<6');
            run('python3', '-m', 'django', 'startproject', 'host', '.');
        },
        async install({ read, write, run, next, frontend }) {
            await next('python3 -m pip install');
            await frontend();
            write('host/settings.py', read('host/settings.py') + "\nINSTALLED_APPS += ['inertia', 'escalated']\n");
            write(
                'host/urls.py',
                "from django.urls import include, path\nurlpatterns = [path('support/', include('escalated.urls'))]\n",
            );
            await next('python3 manage.py migrate escalated');
            run('python3', 'manage.py', 'check');
            run(
                'python3',
                'manage.py',
                'shell',
                '-c',
                'from escalated.models import Ticket; assert Ticket.objects.count() == 0',
            );
        },
    },
    wordpress: {
        setup({ run }) {
            run('wp', 'core', 'download');
            run('wp', 'config', 'create', '--dbname=host', '--dbhost=127.0.0.1', '--dbuser=root', '--dbpass=smoke');
            run(
                'wp',
                'core',
                'install',
                '--url=http://localhost',
                '--title=Host',
                '--admin_user=local',
                '--admin_email=admin@example.test',
                '--admin_password=local-smoke-fixture',
                '--skip-email',
            );
        },
        async install({ next, run }) {
            await next('download');
            await next('wp plugin install');
            await next('wp plugin activate');
            run('wp', 'plugin', 'is-active', 'escalated');
            run('wp', 'eval', 'if (!defined("ESCALATED_VERSION") || !get_option("escalated_version")) { exit(1); }');
            const query = 'SELECT reference FROM {$wpdb->prefix}escalated_tickets';
            run('wp', 'eval', `global $wpdb; $wpdb->get_results("${query}"); if ($wpdb->last_error) { exit(1); }`);
        },
    },
    symfony: {
        setup(ctx) {
            ctx.write('composer.json', '{"require":{"symfony/framework-bundle":"^7.0"}}');
            const version = plan(ctx.dir, 'symfony')
                .find((step) => step.argv?.[1] === 'require')
                .argv[2].split(':')[1]
                .replace(/^\^/, '');
            demo(ctx, 'symfony', version);
            process.env.DATABASE_URL = hostDb + '?serverVersion=17.0.0&charset=utf8';
            const composer = JSON.parse(ctx.read('composer.json'));
            delete composer.require['escalated-dev/escalated-symfony'];
            delete composer.repositories;
            ctx.write('composer.json', JSON.stringify(composer));
            ctx.write('.env', 'APP_ENV=dev\nAPP_SECRET=smoke\nMAILER_DSN=null://null\n');
        },
        async install({ next, frontend, run }) {
            await next('composer config');
            await next('composer require');
            await frontend();
            await next('php bin/console doctrine:migrations:migrate');
            await next('php bin/console escalated:doctor');
            run('php', 'bin/console', 'doctrine:query:sql', 'SELECT COUNT(*) FROM escalated_tickets');
        },
    },
    rails: {
        setup({ run }) {
            run('gem', 'install', 'rails', '--version', '~> 8.0', '--no-document');
            run('rails', 'new', '.', '--name=host', '--skip-git', '--skip-bundle', '--skip-javascript', '--skip-solid');
        },
        async install({ read, write, run, next, manual, frontend }) {
            const deps = manual
                .filter((s) => s.startsWith('In Gemfile add '))
                .map((s) => s.slice('In Gemfile add '.length));
            assert.equal(deps.length, 2);
            write('Gemfile', read('Gemfile') + '\n' + deps.join('\n') + '\n');
            await next('bundle install');
            await frontend();
            run('bundle', 'exec', 'rails', 'generate', 'model', 'User', 'name:string', 'email:string', 'role:string');
            await next('bundle exec rails generate escalated:install');
            await next('bundle exec rails db:migrate');
            await next('bundle exec rails escalated:doctor');
            run('bundle', 'exec', 'rails', 'runner', 'raise unless Escalated::Ticket.count.zero?');
        },
    },
};
