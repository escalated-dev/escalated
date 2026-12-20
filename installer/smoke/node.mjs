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
const { EscalatedModule } = require('@escalated-dev/escalated-nestjs');
class Guard { canActivate() { return false; } }
class Host {}
Module({
  imports: [
    TypeOrmModule.forRoot({ type: 'postgres', url: process.env.HOST_DB, autoLoadEntities: true, synchronize: true }),
    EscalatedModule.forRoot({
      adminGuard: Guard, agentGuard: Guard, customerGuard: Guard, enableWebsockets: false,
      appName: 'Host', appUrl: 'http://localhost'
    }),
  ],
})(Host);
(async () => {
  const app = await NestFactory.createApplicationContext(Host, { logger: ['error'] });
  try {
    await app.get(DataSource).query('SELECT reference FROM escalated_tickets LIMIT 1');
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
        setup({ run }) {
            Object.assign(process.env, {
                DB_HOST: '127.0.0.1',
                DB_PORT: '5432',
                DB_USER: 'postgres',
                DB_PASSWORD: 'smoke',
                DB_DATABASE: 'host',
            });
            run(
                'npx',
                '--yes',
                'create-adonisjs',
                '--kit=api',
                '--db=postgres',
                '--auth-guard=session',
                '--pkg=npm',
                '--git-init=false',
                '.',
            );
        },
        async install({ next, frontend, run }) {
            await next('build');
            await next('npm install');
            await frontend();
            await next('node ace configure');
            await next('node ace migration:run');
            await next('node ace escalated:doctor');
            run('node', 'ace', 'migration:status');
        },
    },
};
