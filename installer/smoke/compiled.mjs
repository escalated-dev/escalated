import assert from 'node:assert/strict';

export const compiledHosts = {
    go: {
        setup({ run }) {
            run('go', 'mod', 'init', 'example.test/host');
        },
        async install({ run, write, next, frontend }) {
            await next('go get');
            await frontend();
            write(
                'main.go',
                `package main
import (
    "database/sql"
    "github.com/escalated-dev/escalated-go/migrations"
    _ "modernc.org/sqlite"
)
func main() {
    db, err := sql.Open("sqlite", "host.db")
    if err != nil { panic(err) }
    defer db.Close()
    if err := migrations.MigrateSQLite(db, "escalated_"); err != nil { panic(err) }
    var n int
    if err := db.QueryRow("SELECT COUNT(reference) FROM escalated_tickets").Scan(&n); err != nil { panic(err) }
}
`,
            );
            run('go', 'mod', 'tidy');
            run('go', 'run', '.');
        },
    },
    dotnet: {
        setup({ run }) {
            run('dotnet', 'new', 'web', '--name', 'Host', '--output', '.', '--framework', 'net8.0');
        },
        async install({ run, write, next, frontend }) {
            await next('build');
            write(
                'NuGet.Config',
                '<configuration><packageSources><add key="local" value="./escalated-packages" /></packageSources></configuration>',
            );
            await next('dotnet add package Escalated');
            await frontend();
            run('dotnet', 'add', 'package', 'Microsoft.EntityFrameworkCore.Design', '--version', '9.0.23');
            write(
                'Program.cs',
                `using Escalated.Data;
using Microsoft.EntityFrameworkCore;
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDbContext<EscalatedDbContext>(o => o.UseSqlite("Data Source=host.db"));
var app = builder.Build();
using var scope = app.Services.CreateScope();
var db = scope.ServiceProvider.GetRequiredService<EscalatedDbContext>();
Console.WriteLine(await db.Tickets.CountAsync());
`,
            );
            await next('dotnet ef database update');
            run('dotnet', 'run', '--no-launch-profile');
        },
    },
    spring: {
        setup({ write }) {
            write('settings.gradle', "rootProject.name = 'host'");
            write(
                'build.gradle',
                `plugins {
    id 'java'
    id 'org.springframework.boot' version '4.2.0'
    id 'io.spring.dependency-management' version '1.1.7'
}
repositories { mavenLocal(); mavenCentral() }
`,
            );
        },
        async install({ read, write, next, manual, frontend, run }) {
            await next('build');
            const coordinate = manual.join(' ').match(/dev\.escalated:escalated-spring:[\d.]+/)[0];
            write(
                'build.gradle',
                read('build.gradle') +
                    `
dependencies {
    implementation '${coordinate}'
    implementation 'org.springframework.boot:spring-boot-starter-data-jpa'
    implementation 'org.springframework.boot:spring-boot-starter-web'
    implementation 'org.springframework.boot:spring-boot-starter-websocket'
    implementation 'org.springframework.boot:spring-boot-starter-mail'
    implementation 'org.springframework.boot:spring-boot-starter-validation'
    implementation 'org.springframework.boot:spring-boot-starter-security'
    runtimeOnly 'org.postgresql:postgresql'
}
`,
            );
            write(
                'src/main/java/host/Host.java',
                `package host;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import dev.escalated.config.EscalatedAutoConfiguration;
@SpringBootApplication
public class Host {
    public static void main(String[] args) {
        try (var context = SpringApplication.run(Host.class, args)) {
            context.getBean(EscalatedAutoConfiguration.class);
        }
    }
}
`,
            );
            await frontend();
            run(
                'gradle',
                '--no-daemon',
                'bootRun',
                '--args=--server.port=0 --spring.mail.host=127.0.0.1 --spring.datasource.url=jdbc:postgresql://127.0.0.1:5432/host --spring.datasource.username=postgres --spring.datasource.password=smoke --escalated.enabled=true --escalated.broadcasting.enabled=true',
            );
        },
    },
    phoenix: {
        setup({ write }) {
            write(
                'mix.exs',
                `defmodule Host.MixProject do
  use Mix.Project
  def project, do: [app: :host, version: "0.1.0", deps: [
    {:phoenix, "~> 1.8"}, {:ecto_sqlite3, "~> 0.15"}
  ]]
  def application, do: [mod: {Host, []}]
end
`,
            );
        },
        async install({ read, write, manual, run, next, frontend }) {
            const dep = manual.join(' ').match(/\{:escalated, git: "[^"]+", tag: "v[\d.]+"\}/);
            assert(dep);
            write('mix.exs', read('mix.exs').replace('deps: [', 'deps: [' + dep[0] + ','));
            write(
                'config/config.exs',
                `import Config
config :host, Host.Repo, database: "host.db", pool_size: 1
config :escalated, repo: Host.Repo, user_schema: Host.User
`,
            );
            write(
                'lib/host.ex',
                `defmodule Host.Repo do
  use Ecto.Repo, otp_app: :host, adapter: Ecto.Adapters.SQLite3
end

defmodule Host.User do
  use Ecto.Schema
  schema "users" do
    field :email, :string
    field :name, :string
    field :is_agent, :boolean
    field :is_admin, :boolean
  end
end

defmodule Host do
  use Application
  def start(_, _), do: Supervisor.start_link([Host.Repo], strategy: :one_for_one)
end
`,
            );
            await next('mix deps.get');
            await frontend();
            run('mix', 'ecto.migrate', '-r', 'Host.Repo', '--migrations-path', 'deps/escalated/priv/repo/migrations');
            await next('mix escalated.doctor');
            run(
                'mix',
                'run',
                '-e',
                'Ecto.Adapters.SQL.query!(Host.Repo, "SELECT reference FROM escalated_tickets LIMIT 1")',
            );
        },
    },
};
