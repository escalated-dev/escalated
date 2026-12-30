import { cpSync } from 'node:fs';
import { join } from 'node:path';
// The empty database the workflow starts. Fixed, so that a job cannot change another one.
export const hostDb = 'postgresql://postgres:smoke@127.0.0.1:5432/host';

export const nodeHosts = {
    nestjs: {
        setup({ write }) {
            write(
                'package.json',
                JSON.stringify({
                    private: true,
                    dependencies: {
                        '@nestjs/common': '^11',
                        '@nestjs/core': '^11',
                        '@nestjs/platform-express': '^11',
                        '@nestjs/typeorm': '^11',
                        typeorm: '^0.3',
                        pg: '^8',
                        'reflect-metadata': '^0.2',
                        rxjs: '^7',
                    },
                    overrides: { '@nestjs-modules/mailer': { glob: '^15.0.8' } },
                }),
            );
        },
        async install({ next, frontend, write, run }) {
            await next('build');
            await next('npm install');
            await frontend();
            write(
                'main.cjs',
                `
require('reflect-metadata');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { TypeOrmModule } = require('@nestjs/typeorm');
const { DataSource } = require('typeorm');
const { EscalatedModule, Ticket } = require('@escalated-dev/escalated-nestjs');
class Guard { canActivate() { return false; } }
class Host {}
Module({
  imports: [
    TypeOrmModule.forRoot({ type: 'postgres', url: '${hostDb}', autoLoadEntities: true, synchronize: true }),
    EscalatedModule.forRoot({
      adminGuard: Guard, agentGuard: Guard, customerGuard: Guard, enableWebsockets: false,
      appName: 'Host', appUrl: 'http://localhost'
    }),
  ],
})(Host);
(async () => {
  const app = await NestFactory.createApplicationContext(Host, { logger: ['error'] });
  try {
    await app.get(DataSource).getRepository(Ticket).count();
  } finally {
    await app.close();
  }
})();
`,
            );
            run('node', 'main.cjs');
        },
    },
    adonis: {
        setup({ dir, run, read, write }) {
            run('git', 'init', '-q', '.starter');
            run(
                'git',
                '-C',
                '.starter',
                'fetch',
                '--depth=1',
                'https://github.com/adonisjs/starter-kits.git',
                'efc5e3183fc6d4bd6fd1ae8e2fa2ba99dad0717f',
            );
            run('git', '-C', '.starter', 'checkout', 'FETCH_HEAD', '--', 'api');
            cpSync(join(dir, '.starter/api'), dir, { recursive: true });
            write('.env', read('.env.example'));
            run('npm', 'ci');
            run('node', 'ace', 'generate:key');
        },
        async install({ next, frontend, run }) {
            await next('build');
            await next('npm install');
            await frontend();
            await next('node ace configure');
            await next('node ace migration:run');
            await next('node ace escalated:doctor');
            run('node', 'ace', 'migration:status');
            const query =
                "new (require('better-sqlite3'))('tmp/db.sqlite3').prepare('SELECT reference FROM escalated_tickets').all()";
            run('node', '-e', query);
        },
    },
};
