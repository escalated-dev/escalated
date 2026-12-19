# Install Escalated in an existing app

Start in the directory containing the application's manifest. Run the [interactive command](../README.md#quick-start) or preview it first. Empty folders are left alone. In a monorepo, change into the application first. If more than one backend matches, pass `--framework` with one of the detected names.

### Preview on macOS or Linux

```sh
curl -fsSL https://raw.githubusercontent.com/escalated-dev/escalated/main/install.sh | sh -s -- --dry-run
```

### Preview on Windows

```powershell
& ([scriptblock]::Create((Invoke-RestMethod https://raw.githubusercontent.com/escalated-dev/escalated/main/install.ps1))) --dry-run
```

Append `--framework laravel` to either preview to select Laravel. To inspect the code locally, download [escalated.mjs](escalated.mjs) and run `node /path/to/escalated.mjs --dry-run` from the application. No npm dependencies are needed for the installer. Both launchers check the downloaded module against their embedded SHA-256 digest. Review the launcher before running it. If the digest differs, fetch a fresh launcher and retry.

## Run the plan

Use Node.js 22+ (24+ for AdonisJS) and the tools for your framework. Check the backup, environment, target database and pending migrations first. Package managers, project scripts, third-party build tools and native setup commands run with your permissions. Only install in applications you trust.

- The preview reads local manifests. It runs no application commands. Without an interactive terminal the installer ends after the preview.
- Type `y` to run a displayed command or build. At a **Check** step, make the requested edits yourself before confirming. The backend README linked in the preview covers the framework-specific code.
- Press Enter to stop. Completed changes stay in place. On failure, fix the cause and review the next preview before proceeding. Native commands can make several changes in one step. Inspect their output, especially after partial installs.
- For a separate frontend, use its own package manager to add `@escalated-dev/escalated@0.12.15` and register the [Inertia pages](../docs/getting-started.md). For a root `package.json`, check the proposed package manager. The installer considers `packageManager` and npm, pnpm, Yarn and Bun lockfiles.

## Backend steps

| Option | How setup works |
| --- | --- |
| `laravel` | Composer installs 1.9.26. Applications without SAML can use phpseclib 3 or 4. For SAML, [require the toolkit explicitly](https://github.com/escalated-dev/escalated-laravel/blob/v1.9.26/docs/access-control.md#upgrading-a-saml-installation-to-1925) before upgrading. For a fresh npm app, Artisan publishes files, offers migration and permission setup, runs npm and can edit the User model and environment. For other package managers or an existing UI, the guide separates those steps. With a published config it avoids running setup again. Check gates, scheduling, the Vue resolver and Tailwind sources before visiting `/support`. |
| `symfony` | Composer uses the GitHub VCS repository. Register the bundle, configure Inertia, import routes and review Doctrine migrations. |
| `rails` | Add the GitHub engine and locale gem to the Gemfile, then run Bundler, the generator, migrations and the doctor check. |
| `django` | Activate the project virtual environment. Review the PyPI pin, apps and URL configuration before migrating. |
| `go` | Go fetches the tagged module. Wire migrations, the router and access guards into your application. |
| `phoenix` | Add the Git dependency, fetch it with Mix and substitute the actual repository name in the Ecto migration command. Configure router pipelines and recurring jobs. |
| `wordpress` | WP-CLI installs and activates the release ZIP. For manual setup, download the ZIP in the preview, upload it through Plugins, activate it, then configure Escalated and WP-Cron. |
| `nestjs` | Git and npm build the package. Configure TypeORM, application guards, the UI and recurring jobs. |
| `adonis` | Git and npm build the package. Ace configures the adapter. Check authorization before migrating. |
| `dotnet` | Git and the .NET SDK build the package. Configure the local source in the application's NuGet.Config, register services and endpoints, then review the EF Core update. |
| `spring` | Git and the Gradle wrapper build into the local Maven cache. Add the dependency to Maven or Gradle and check database and UI settings before startup. |

## Local builds

For NestJS, AdonisJS, .NET and Spring Boot the installer clones a tagged release into a temporary folder and verifies the expected Git commit before building. The build uses network access and can populate normal tool caches. No package is submitted to a registry.

Keep the generated `escalated-packages/` archive alongside the application and its lockfile for npm-compatible installs or local NuGet restores. If a build succeeded but installation stopped, review the existing archive and finish with the displayed package command. The installer refuses to overwrite it. Spring builds must be available in the local Maven cache of each build environment.

Before deploying, sign in as a customer and as staff, verify which pages each can access, send a test ticket and confirm the scheduled jobs run.

## Maintaining the installer

Run `node --test installer/checks.mjs` from the Escalated repository. When the module changes, compute the SHA-256 of its LF file with `sha256sum installer/escalated.mjs` or `Get-FileHash installer/escalated.mjs` and update both launchers. The tests exercise each platform's launcher with a local download fixture and check that a changed digest stops execution.
