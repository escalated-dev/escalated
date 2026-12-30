# Install Escalated in an existing app

Start in the directory containing the application's manifest. Run the [interactive command](../README.md#quick-start) or preview it first. Empty folders are left alone. In a monorepo, change into the application first. The installer then uses the package manager of the workspace root, up to the repository root. If more than one backend matches, pass `--framework` with one of the detected names.

### Preview on macOS or Linux

```sh
curl -fsSL https://raw.githubusercontent.com/escalated-dev/escalated/main/install.sh | sh -s -- --dry-run
```

### Preview on Windows

```powershell
& ([scriptblock]::Create((Invoke-RestMethod https://raw.githubusercontent.com/escalated-dev/escalated/main/install.ps1))) --dry-run
```

Append `--framework laravel` to either preview to select Laravel. To inspect the code locally, download [escalated.mjs](escalated.mjs) and run `node /path/to/escalated.mjs --dry-run` from the application. No npm dependencies are needed for the installer. Both launchers download the module from a fixed commit and check it against their embedded SHA-256 digest. Review the launcher before running it. If the digest differs, fetch a fresh launcher and retry.

## Run the plan

Use Node.js 22+ (24+ for AdonisJS) and the tools for your framework. Check the backup, environment, target database and pending migrations first. Package managers, project scripts, third-party build tools and native setup commands run with your permissions. Only install in applications you trust.

- The preview reads local manifests. It runs no application commands. Without an interactive terminal the installer ends after the preview.
- Type `y` to run a displayed command or build. At a **Check** step, make the requested edits yourself before confirming. The backend README linked in the preview covers the framework-specific code.
- Press Enter to stop. Completed changes stay in place. On failure, fix the cause and review the next preview before proceeding. Native commands can make several changes in one step. Inspect their output, especially after partial installs.
- For a separate frontend, use its own package manager to add `@escalated-dev/escalated@0.12.16` and register the [Inertia pages](../docs/getting-started.md). For a root `package.json`, check the proposed package manager. The installer considers `packageManager`, `pnpm-workspace.yaml` and npm, pnpm, Yarn and Bun lockfiles. If they conflict, backend steps still run and the UI step asks you to resolve the conflict and add the package yourself. NestJS and AdonisJS stop until it is resolved.

## Backend steps

| Option | How setup works |
| --- | --- |
| `laravel` | Composer requires `^1.9.27.1`, so later 1.x patches install with `composer update`. Composer selects 1.9.28 or later, which includes the SAML toolkit. On PHP 8.2 or with phpseclib 4 it selects 1.9.27.1, the same code without the toolkit. There, SAML [needs the toolkit in the application](https://github.com/escalated-dev/escalated-laravel/blob/v1.9.26.1/docs/access-control.md#the-saml-toolkit). For a fresh npm app, Artisan publishes files, offers migration and permission setup, runs npm and can edit the User model and environment. For other package managers or an existing UI, the guide separates those steps. With a published config it avoids running setup again. Check gates, scheduling, the Vue resolver and Tailwind sources before visiting `/support`. |
| `symfony` | Composer requires `^0.3.18` from the GitHub VCS repository. Register the bundle, configure Inertia, import routes and review Doctrine migrations. |
| `rails` | Add the GitHub engine and locale gem to the Gemfile, then run Bundler, the generator, migrations and the doctor check. |
| `django` | Detected from `manage.py` or a Django entry in `pyproject.toml` dependencies, `Pipfile` or requirements files. Activate the project virtual environment. Review the PyPI pin, apps and URL configuration before migrating. |
| `go` | Go fetches the tagged module. Wire migrations, the router and access guards into your application. |
| `phoenix` | Add the Git dependency, fetch it with Mix and substitute the actual repository name in the Ecto migration command. Configure router pipelines and recurring jobs. |
| `wordpress` | The installer downloads the release ZIP to `escalated-packages/`, checks its pinned SHA-256 digest, then WP-CLI installs and activates it. For manual setup, download the ZIP in the preview, compare its digest, upload it through Plugins, activate it, then configure Escalated and WP-Cron. |
| `nestjs` | Git and npm build the package. Configure TypeORM, application guards, the UI and recurring jobs. |
| `adonis` | Git and npm build the package. Ace configures the adapter. Check authorization before migrating. |
| `dotnet` | Git and the .NET SDK build the package. Without a NuGet.Config the installer creates one with [package source mapping](https://learn.microsoft.com/nuget/consume-packages/package-source-mapping), so `Escalated` comes only from `./escalated-packages` and other packages from nuget.org. An existing NuGet.Config must map `Escalated` only to the local source before the package is added. Map any other sources you use. Reference `Microsoft.EntityFrameworkCore.Design` 9.0.23 in the startup project and install `dotnet-ef` 9. Register services and endpoints, then review the EF Core update. |
| `spring` | Git and the Gradle wrapper build into the local Maven cache. Add the dependency to Maven or Gradle. Provide a `JavaMailSender` bean or set `spring.mail.host` with the mail starter. Check database and UI settings before startup. |

## Resuming an interrupted install

The installer keeps existing adapter dependencies. Check the version actually installed before retrying setup. If it needs updating, stop the installer, follow the adapter guide to update the dependency and its lockfile, then preview again.

- Rails v0.7.18 can load copied migrations twice. Use v0.7.19 or later and run `bundle update escalated` before generating or running migrations. Keep existing migration history.
- AdonisJS v0.7.17 can fail during configuration. Update the local archive reference to v0.7.18 or later. Ace skips previously copied migrations, so change their old `../../src/helpers/user_id_column.js` imports to `@escalated-dev/escalated-adonis/helpers/user_id_column`.
- .NET v0.2.18 can report success after migrating a temporary SQLite database. Check the configured host database for `escalated_tickets`. If missing, upgrade the local package and run the migration again against the correct database.

## Local builds

For NestJS, AdonisJS, .NET and Spring Boot the installer clones a tagged release into a temporary folder and verifies the expected Git commit before building. The build uses network access and can populate normal tool caches. No package is submitted to a registry.

Keep the generated `escalated-packages/` archive alongside the application and its lockfile for npm-compatible installs or local NuGet restores. If a build succeeded but installation stopped, review the existing archive and finish with the displayed package command. The installer refuses to overwrite it. Spring builds must be available in the local Maven cache of each build environment.

Before deploying, sign in as a customer and as staff, verify which pages each can access, send a test ticket and confirm the scheduled jobs run.

## Maintaining the installer

Run `node --test installer/checks.mjs` from a full clone of the Escalated repository. The launchers fetch `installer/escalated.mjs` from a fixed commit on `main`, so a merged change reaches users only when the launchers move to it:

1. Merge the installer change.
2. On an up-to-date `main`, run `node installer/pin.mjs` (or `node installer/pin.mjs <commit>`). It writes the commit and the SHA-256 of that commit's file into both launchers.
3. Open a pull request with the two launchers.

The tests check that both launchers name the same commit on `main` and that the digest matches the file at that commit. They also run each platform's launcher with a local download fixture and check that a changed digest stops execution.
