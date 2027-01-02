# Changelog

All notable changes to `@escalated-dev/escalated` will be documented in this file.

## [Unreleased]

### Fixed

- Plugin components on a page and plugin widgets on the agent dashboard show in a built app when the plugin registers them (`app.use(plugin)`). They were looked for only in a folder that a build does not include.
- The agent dashboard is drawn for a dark panel when the panel is dark. Its headings were dark on black and its cards and badges were light.
- The API tokens, browser extension and AI assistant pages are drawn for a light panel when the panel is light. They were always drawn dark.
- An embedded admin panel keeps the theme its host page set after going to another page.

## [0.12.18] - 2027-01-01

### Added

- The agent ticket page takes `attachmentsEnabled` too. With `false` the composer offers and sends no files. Without the prop nothing changes.

### Fixed

- Ticket composer: text in an open input method is kept when the ticket is left.

## [0.12.17] - 2027-01-01

### Added

- Backends that do not store files can send `attachmentsEnabled: false` to the customer, guest and admin ticket pages. The file field is then not shown and nothing about files is sent. Without the prop nothing changes.

### Changed

- The widget bundle now includes Vue 3.5.48.

### Fixed

- Ticket tags: Enter in the tag filter picks the first match only after something was typed.
- Ticket tags: Enter on a tag in the list switches that tag instead of opening a ticket.
- Setting up two-factor shows a QR code to scan and the key to type. Before, it only showed the setup address as text. The code is drawn in the browser by `uqr`, a new dependency without dependencies of its own.
- Screen readers name each box of the two-factor code and read out a refused code on the sign-in page.
- The error page (403, 404, 429 and others) has a "Go back" button when the backend sends no `home` address. Before, there was no way off the page.
- Success and error messages from the backend show on admin, customer and guest pages. Before, only the agent panel showed them. Inside your own Vue layout they are still yours to show, from `page.props.flash`.
- Files added to a new ticket by a customer or guest are sent with it and listed on the form. Before, they were dropped without a message. A refused file shows the reason.
- Fields on the customer and guest ticket pages have names that screen readers read out, field errors are announced, and files can be added with the keyboard.
- A refused reply or rating on a ticket page says why. Before, nothing happened.
- The import pages have the admin navigation and show messages from the backend, such as expired credentials.
- A backend message is no longer shown again each time the page refreshes part of its data, such as the inbox counts.
- The import progress page follows an import again after it is resumed or cancelled, without a reload.
- An import that could not start can be started again and says why, and the import credential boxes have names that screen readers read out.
- Copying a guest ticket link or a new API token says when the browser refused, as it does without HTTPS.
- Notifications: the list and the unread count are fetched again after something is marked read, so they match the backend.
- Ticket composer and live chat: unsent text and files stay with their own ticket, account and agent. Before, they could show up in another ticket. Drafts saved in the browser by earlier versions are not shown.
- Ticket composer and live chat: an internal note in progress never becomes a public reply when the mode changes meanwhile, also while an input method is open.
- Ticket composer: a refused reply or note is reported even when the text, mode or ticket changed while it was sending, and a sent one does not come back as a draft.
- Live chat: the box is cleared as soon as a message is sent. A refused message comes back once the box is free, also after opening another chat or page.

## [0.12.16] - 2026-12-30

### Fixed

- A wrong code while setting up two-factor shows a message and keeps the setup open. Before, the setup closed without a word and had to be started again with a new secret.
- The widget bundle names the libraries inside it, with their licenses.
- Security: message bodies and knowledge base articles now keep only known-safe HTML elements and attributes. Message bodies no longer keep `class`, `id` or `name` attributes, and article embeds must be `https` pages on another origin.
- The two-factor settings page asks for an authenticator or recovery code before turning two-factor off, when the backend sends `disable_requires_code`. Other backends keep the current confirmation.
- Security: mention badges are added to message text only, never inside HTML attributes.
- Installer: require Laravel and Symfony packages with a caret range (`^1.9.26`, `^0.3.16`) so hosts receive patch releases. Version ranges now reach Composer intact on Windows.
- Installer: map the .NET `Escalated` package only to the local build with NuGet package source mapping. A new NuGet.Config is created with the mapping, and an existing one must contain it before the package is added.
- Installer: download the WordPress release ZIP and check its pinned SHA-256 digest before WP-CLI installs it.
- Installer: launchers fetch the installer from a fixed commit, so the embedded digest always describes the same file. `installer/pin.mjs` moves both launchers to a new commit.
- Installer: use the package manager of the workspace root in pnpm, Yarn, Bun and npm monorepos instead of falling back to npm.
- Installer: conflicting JavaScript lockfiles now hold back only the UI step. Backend-only steps such as Composer, Bundler and Go still run.
- Installer: detect Django only from `manage.py` or a real dependency entry, not from any mention of Django in `pyproject.toml`.

## [0.12.15] - 2026-12-16

### Fixed

- Show SSO provider errors and explain how to restore unavailable SAML support. Administrators can still switch providers or disable SSO. Hosts that omit the availability flag retain their existing behavior.

### Added

- Guide installation in existing applications with shell and PowerShell launchers, a preview and framework-specific prompts for eleven backends.

## [0.12.14] - 2026-12-12

### Added
- **Connect an AI assistant page for agents.** `Escalated/Agent/ConnectAiAssistant`
  lets an agent name a connection and create an MCP token, shows the token once
  next to the server URL, and fills both into four tabs: a prompt to paste into
  Claude Code, a `claude_desktop_config.json` entry using `mcp-remote`, `mcp.json`
  snippets for Cursor and VS Code, and a note on why the ChatGPT and claude.ai
  web apps cannot connect yet (they need OAuth). Every snippet has a copy button.
  It lists the agent's connections with last use and revokes one after an
  inline confirmation. Create and revoke are JSON requests to the `create_url`
  and `revoke_url_template` props. It says what an assistant may do under the
  admin's settings and warns that ticket text is untrusted.
- **MCP server settings page for admins.** `Escalated/Admin/Settings/Mcp` has the
  three settings (`mcp_enabled`, `mcp_allow_customer_replies`,
  `mcp_allow_ticket_updates`) and shows the endpoint URL.
- **AI assistants link in the agent rail** when the backend shares
  `escalated.mcp_connect_url` (it does only while MCP is on).
- **Links to settings pages on Admin Settings.** An optional `setting_pages`
  prop (`[{key, label, description?, url}]`) lists settings pages that live on
  their own screen. A backend that sends nothing gets the page as before.
- The API tokens list labels tokens of kind `mcp`.
- Strings are under `mcp.*` and `setting_pages.*`, in English only; other
  locales fall back to English.
- **AI assist.** Agents can draft a reply, summarize a ticket and rewrite
  their own text with an AI provider the admin connects. `Agent/TicketShow`
  takes a new optional `ai` prop (`{ enabled, features }`, or null); with it
  the composer shows "Suggest reply" (reply mode), a "Rewrite" menu (improve,
  shorten, more formal, more friendly, fix spelling and grammar, translate)
  and "Undo", and the ticket sidebar shows an on-demand "AI summary". Nothing
  is sent until the agent clicks, and a draft is never sent on its own. New
  page `Escalated/Admin/Settings/AiAssist` manages connections (presets fill
  the base URL; keys are write-only), Test connection, Fetch models, the
  feature switches, instructions, what is sent, limits and the last 100
  requests. The Settings page links to it only when the backend registers
  `escalated.admin.settings.ai`. Without the new prop and route nothing
  changes. English strings under `ai_assist.*`; other locales fall back to
  English. See `docs/ai-assist.md`.
- **"Replies by Email" settings on `Escalated/Admin/Settings`.** Controls for
  agent reply by email (`agent_replies_enabled`,
  `agent_replies_require_authentication`, `agent_replies_allowed_domains`,
  `agent_replies_notify_on_rejection`, and `agent_replies_trusted_authserv_ids`,
  the mail servers whose Authentication-Results header the sender check
  trusts), for what an emailed reply does to a
  resolved or closed ticket (`reopen_on_requester_reply`,
  `reopen_on_agent_reply`: `always`, `resolved_only` or `never`) and for
  cutting quoted text from customer replies (`strip_quoted_requester_replies`).
  A backend shows them by listing the keys in `supported_settings`; a backend
  that sends no `supported_settings` neither shows nor posts them, so the
  legacy payload is unchanged. An optional `agent_replies_notice` prop shows a
  server-worded note in the section (for example when no signing secret is
  set). English only, like the rest of the page.
- **Ticket email switches on the email settings page.**
  `Escalated/Admin/Settings/EmailSettings` takes two optional props,
  `notifyAgentsByEmail` and `notifyRequestersByEmail`. When a backend passes
  them, the page shows a Notifications section with a switch for each ("Email
  agents about ticket activity", "Email requesters about ticket activity") and
  posts them as `notify_agents_by_email` and `notify_requesters_by_email`.
  A backend that passes neither sees the page exactly as before: no new
  section and no new fields in the form. The strings are in English under
  `admin.settings.*`; other locales fall back to English. Used by
  escalated-nestjs, escalated-adonis, escalated-symfony and escalated-spring.

### Fixed
- **The MCP settings page renders on backends without an `escalated.admin.settings`
  route.** Its back link called `route('escalated.admin.settings')` directly, and a
  Ziggy-style helper throws on an unknown name, so the page failed to render where
  the settings page has another route name. It now falls back to
  `/{prefix}/admin/settings`.
- **Presence no longer lists the agent as viewing their own ticket (#272).**
  An Echo presence channel's members include the current user, so with
  broadcasting on, `PresenceIndicator` always showed the agent in "Also
  viewing" and was never empty. It takes a new `currentUserId` prop and leaves
  that user out, as the polling endpoint already does; `TicketDetailPane`
  passes its own `currentUserId` through. Without the prop it behaves as
  before.

## [0.12.13] - 2026-11-26
### Added
- **Browser extension pages for agents.** `Escalated/Agent/ConnectExtension` is
  the consent screen a backend renders when a browser extension asks to
  connect: it shows the extension ID next to the name the extension gave
  itself, says what approving allows, and posts the original request back to
  the backend's `approve_url` or `deny_url` only when the agent clicks (never
  automatically). `Escalated/Agent/BrowserExtensions` lists the agent's
  connected extensions with their extension ID, last use and expiry, and
  revokes one after an inline confirmation. Both pages tell the agent that a
  connected extension can read and act on tickets as them (an agent token can
  also change status, priority and assignment, apply macros, add notes and
  create tickets), not only read and answer them. Strings are in all 14
  locales under `browser_extensions.*`.
- **Browser extensions link in the agent rail.** When the backend shares
  `escalated.browser_extensions_url`, the agent rail footer links to that page
  and marks it current while it is open. A backend that does not share the
  key (or serves no such page) gets no link.
- **Token kind on the admin API tokens page.** `Escalated/Admin/ApiTokens/Index`
  reads optional `kind` and `extension_id` fields on each token: a
  `browser_extension` token gets a translated "Browser extension" badge
  (`browser_extensions.kind_badge`) and its extension ID, and any other kind
  is shown as sent. Tokens without the fields render as before.

## [0.12.12] - 2026-11-26

### Fixed
- **Agent live chat works with the backend's events and routes (#260).** The
  agent ticket page now shows incoming `chat.message` broadcasts (it pushed
  `undefined`), names the visitor from `chat.typing`'s `user_name` and ignores
  agents typing, and no longer shows the agent's own message twice. Sending,
  typing, ending and transferring go through the chat routes by name
  (`escalated.agent.chat.*`, then `escalated.admin.chat.*` for an admin)
  instead of the visitor's widget routes, which took the visitor's token. A
  host without a chat message route sends through the ticket's reply or note
  route. Internal notes written in the chat composer are sent as notes.
- **The live chats panel lists the agent's chats and the queue.** It reads
  `escalated.active_chats` and the new `escalated.chat_queue`, accepts a
  waiting chat through `escalated.agent.chat.accept`, opens a chat's ticket on
  click, follows the agent's status, and refreshes on the queue and agent
  channels. See docs/agent-panel.md#live-chat.
- The chat bar's Transfer menu lists the agents the ticket can be assigned to
  (it had none).
- The chat composer on the agent ticket page no longer offers attachments,
  which were never sent.
- The Tailwind setup in docs/host-integration.md said Tailwind 4 needs no
  setup. It does: v4 skips `node_modules`, so add
  `@source '../../node_modules/@escalated-dev/escalated/src';` to your CSS.
  The v3 `content` glob now includes `.js` files too (#261).

### Added
- `useAgentChats()` and `chatRoute()` (src/composables/useAgentChats.js), and
  `subscribeToAgentChats()` on `useChat()`. `ActiveChatsPanel` takes `queue` and
  emits `accept` and `refresh`.
- Translations in all 14 locales for `chat.waiting`, `chat.send_failed` and
  `chat.accept_failed`.
- `useAgentStatus` and `AGENT_STATUSES` are exported from the package root,
  for hosts that build their own agent layout (#261).
- `EscalatedPlugin` takes `echo`, a Laravel Echo instance for apps that do
  not put it on `window.Echo`, and `pollInterval` (ms, default 30000, 0 off).
- Without Echo, the agent ticket list reloads its tickets every
  `pollInterval` while the tab is visible, instead of only on a manual
  refresh. Open tickets and live chat still need Echo.
- `Escalated/Admin/Users/Index` takes `roleToggles` (default true). With
  `false` the Admin and Agent switches show each user's access but are
  read-only, for backends whose host app decides staff access.
- `Escalated/Admin/Settings` takes `inbound_email_notice`, shown in place of
  the inbound email controls when the backend cannot receive email yet.

## [0.12.11] - 2026-11-25

### Upgrading
- **Unprefixed page names now go to your resolver first.** When the host
  passes a fallback to `resolveEscalatedPage`, a name without `Escalated/`
  always goes to it, even if this package ships a page at the same path. A
  host that relied on `Admin/...` names resolving to package pages through a
  fallback should render them as `Escalated/Admin/...` (the backends already
  do). Hosts that pass no fallback are unaffected.
- **Panel defaults without `theme.panel`.** The plugin (or `EscalatedLayout`
  without the plugin) adds the default panel tokens in a cascade layer
  (`escalated-defaults`) declared first, so host CSS, layered or not, and
  `theme.panel` still win.
- The widget bundle now builds its CSRF headers through the shared helper.
  It sends the same headers as before, so the backends' vendored widgets do
  not need updating for this release.

### Added
- `SchedulerWarning` and an optional `scheduler` prop on `Escalated/Admin/Settings`,
  `Escalated/Admin/Reports` and `Escalated/Admin/Reports/Dashboard`: a banner
  naming the jobs to schedule when the backend reports they are not running.
- `SlaTimer` takes `stoppedAt`.
- Translations in all 14 locales for the new strings: `sla.met`, `sla.missed`,
  `scheduler.*` and `knowledge_panel.*`. The read-only assignee reuses
  `ticket.assignee` and `ticket.unassigned`.

### Fixed
- Host pages sharing a path with a package page (`Admin/Users/Index`,
  `Auth/TwoFactorChallenge`, `Error`) were replaced by the package's page.
- `SlaTimer` drew dark colours in light mode (it tested the injected
  `esc-dark` ref instead of its value).
- SLA cards kept counting down after the first response, resolution or
  close. A stopped clock now shows Met or Missed.
- `TicketSidebar` showed no assignee to viewers who cannot reassign.
- Agent and admin ticket pages had no document title; both now use
  "#REF Subject" for the title and the page heading.
- `KnowledgePanel` made up "placeholder" articles for every search. It now
  searches the host's knowledge base and renders nothing without one.
- Plain-text replies and pinned notes lost their line breaks.
- The portal's New Ticket and Create Ticket buttons ignored `theme.primary`.
- `fetch()` calls sent the CSRF token only from a `csrf-token` meta tag, so
  hosts without one got 419s (presence pings, saved views, chat, mentions).
  They now fall back to the `XSRF-TOKEN` cookie and send same-origin
  credentials.
- Panel buttons rendered blank unless `theme.panel` was set.

## [0.12.10] - 2026-11-07

### Upgrading
- No host changes. This release only updates build tooling in the lockfile;
  the package's dependencies and peer ranges are unchanged.
- The widget bundle (`dist/widget/escalated-widget.js`) is unchanged apart
  from its version banner: built from this release and from 0.12.9 with the
  locked dependencies, the two are byte-identical before the version bump, so
  the backends' vendored widgets stay as they are.

### Changed
- **Dependencies (dev, lock):** tailwindcss and @tailwindcss/postcss 4.3.5,
  postcss 8.5.32, autoprefixer 10.6.2 and @vitejs/plugin-vue 6.0.10, within
  the existing ranges (#252).

## [0.12.9] - 2026-11-05

### Upgrading
- **Everything new is optional and gated on the backend.** The notifications
  bell, read/unread controls, knowledge-base search, customer presence and
  the agent status route appear only when the backend shares the matching
  prop or defines the matching route (ADR 2026-11-05-agent-panel-data). A
  backend that sends none of them renders the agent panel as 0.12.8 did. The
  escalated backends send them from their releases of 2026-11-05; those
  releases add tables (`ticket_reads`, `customer_presence`,
  `notifications`, agent statuses) and need their migrations run.
- **Agent status posts to `escalated.agent.status` first.** The Online /
  Away / Offline menu used to post only to `escalated.admin.chat.status`; it
  now prefers the agent route and falls back to the admin one. On the
  backends whose live-chat routing reads the agent's own status, an agent
  must set themselves Online to receive chats.
- **The @mention picker follows the host's route.** When the shared route
  list has `escalated.admin.agents.search` it requests that URL instead of
  the hard-coded `/support/admin/agents/search`. A host that proxied the old
  path for a non-`/support` prefix can drop the proxy.
- **Admin embedding is off by default.** `layoutScope` defaults to
  `['customer']`, so `layout` wraps the customer pages exactly as before.
  Listing `'admin'` (and optionally `'agent'`), the backend's
  `escalated.embed` flag, `<EscalatedNavigation />` and the iframe connector
  (`@escalated-dev/escalated/embed`, a new package export) only matter once a
  host opts in; see docs/embedding-admin.md.
- The widget bundle (`dist/widget/escalated-widget.js`) is unchanged apart
  from its version banner: built from this release and from 0.12.8 with the
  locked dependencies, the two are byte-identical before the version bump.

### Fixed
- The @mention picker in the reply, note and chat composers now searches the
  host's `escalated.admin.agents.search` route when the host defines it, so
  backends whose routes are not under `/support` (the `/escalated` prefix of
  the NestJS, Go and Spring packages, or a custom prefix) are reached. Without
  the route it still requests `/support/admin/agents/search`.

### Added
- **Embedding the admin in your own admin panel (optional).** Off unless you
  opt in; with only `layout` set nothing changes. New `layoutScope` plugin
  option (default `['customer']`): list `'admin'` (and optionally `'agent'`)
  and those pages render inside your layout, the admin chrome-free (no
  Escalated sidebar or top bar). `layouts` registers named layouts a backend
  can pick per page. Pages honour the backend's `escalated.embed` flag
  (chrome-free under any host prefix). `<EscalatedNavigation />`,
  `useEscalatedNavigation()` and `escalatedNavIcons` render the
  `escalated.navigation` menu in your sidebar. iframe mode: an allow-listed
  `postMessage` bridge (height, theme, navigation) and a host helper,
  `connectEscalatedFrame`, from `@escalated-dev/escalated/embed`. See
  docs/embedding-admin.md and ADR 2026-11-05-embeddable-admin.
- **Knowledge-base search on the ticket page.** With the host's
  `escalated.agent.kb.search` route, Related in the customer panel gets an
  article search (open in a new tab, or insert the link into the reply) and
  the composer toolbar gets Insert article link. Internal articles are shown
  to agents but never inserted. Hidden without the route or with the
  knowledge base off. See ADR 2026-11-05-agent-panel-data.
- **Notifications bell.** When the backend shares `escalated.notifications`
  (`{ unread_count }`) and has `escalated.agent.notifications.index`, the top
  bar shows a bell with the unread count and a popover with the feed (newest
  first, Show more, Unread only, Mark all read). Clicking an item marks it
  read and opens its ticket. `notification.created` on the agent's channel
  updates it live. Hosts without the prop or route get no bell. See ADR
  2026-11-05-agent-panel-data.
- **Mark tickets read and unread.** With the host's
  `escalated.agent.tickets.read` / `.unread` routes, each inbox row gets a
  menu with Mark as read / Mark as unread (`Shift U` for the focused row), the
  bulk bar gets Mark read / Mark unread (`mark_read` / `mark_unread` on the
  bulk route), and the ticket's overflow menu gets Mark as unread. The change
  shows at once and rolls back if refused. The rail marks queues with unread
  tickets from the optional `inbox.unread`. Hosts without the routes see no
  new controls. See ADR 2026-11-05-agent-panel-data.
- **Agents set their own status through the agent route.** The Online / Away /
  Offline menu posts to `escalated.agent.status` when the host has it, and
  falls back to the admin live-chat route `escalated.admin.chat.status`
  otherwise. It offers only the values in the optional shared
  `escalated.agent_statuses`, keeps the `agent_status` the backend answers
  with, and goes back to the previous status when the backend refuses the
  change. See ADR 2026-11-05-agent-panel-data.
- **Customer presence in the ticket's customer panel.** "Online now" when the
  ticket's optional `requester_online` is true (or the chat is live), else
  "Last seen ..." from the optional `requester_last_seen_at`. Without either
  field nothing is shown. See ADR 2026-11-05-agent-panel-data.

### Changed
- The README's Layout Integration section now says what `layout` has always
  done: it wraps customer pages; admin and agent pages keep their own chrome
  unless listed in `layoutScope`.
- The API tokens screen posts to the embedded admin's base URL when the admin
  is embedded (unchanged otherwise).

## [0.12.8] - 2026-11-04

### Upgrading
- **The agent panel is redesigned** (#227 to #237). Pages under `/agent`
  use a rail and top bar instead of the old top navigation,
  `Agent/TicketIndex` is a list beside a detail pane, and `Agent/TicketShow`
  is a conversation-first workspace with a customer and details panel and a
  new composer. Page names and the props they already read are unchanged,
  and the admin layout is untouched. Hosts that restyle the agent pages with
  their own CSS should check them; the panel tokens (`theme.panel`) still
  apply.
- **New optional agent page props**, all listed in `pages.json` and
  documented in `docs/agent-panel.md`: `inbox` and `queue` on
  `Agent/TicketIndex` and `Agent/TicketShow` (rail counts, saved views, the
  queue title and stat strip), `agents` (`[{ id, name }]`, for reassigning)
  on `Agent/TicketShow`, and `ticket.requester_tickets` (the customer's
  other conversations). A backend that sends none of them gets the same
  lists and tickets without counts, views, the reassign list or previous
  conversations. The escalated backends send them from their releases of
  2026-11-04.
- **The customer panel reads only `requester_tickets`.** It used to list
  `related_tickets` (linked tickets on escalated-laravel) as the customer's
  recent tickets; linked tickets now show under Related only.
- **Snooze, unsnooze and agent status from the agent panel** call
  `escalated.agent.tickets.snooze` / `escalated.agent.tickets.unsnooze`
  (the admin routes for admins) and, when the host has it,
  `escalated.admin.chat.status`. A backend without these routes keeps the
  rest of the panel; the actions fail with an error toast.
- `TicketFilters` gains `showSearch` and `showSaveView` (both `true` by
  default) and `KeyboardShortcutHelp` gains `withList` and `agent`; existing
  uses render as before.

### Fixed
- **Customer history.** The customer tab listed `related_tickets` (a
  ticket's linked tickets on escalated-laravel) as the customer's recent
  tickets. The panel reads only `requester_tickets`.
- The composer's hidden file input has an accessible name.
- **Light panel contrast.** The light theme's tertiary text (`#646b78`), urgent
  priority (`#b31b1b`), SLA breach (`#b91c1c`) and SLA warning (`#a34807`)
  are a shade darker so they hold WCAG AA (4.5:1) on hovered, active and
  selected rows and on the urgent tint. Hosts that set these tokens keep
  their own values.
- **Agent inbox rows.** Hovering a row kept the initials circle but showed the
  browser's native checkbox (a black square in dark mode); on the ticket page,
  where rows are not selectable, the avatar vanished. Rows now keep the circle
  and show a token-styled checkbox only where rows can be selected. The first
  `j`/`k` lands on the current row instead of skipping it, and each age shows
  the full date and time on hover.
- **Queues while searching.** Searching, filtering, clicking a stat tile or
  paging inside a queue keeps its title and its highlight in the rail.
- **Agent panel focus and contrast.** Placeholders use the tertiary token
  (AA in both modes); the composer shows focus on its border; every control on
  the agent pages has the accent focus ring.
- **Popovers.** The tag picker is a filterable menu with tag colours that
  closes on Escape or a click outside. The filter popover drops its second
  search box and the "Save as View" button nothing listened to, and closes
  the same way. `TicketFilters` gains `showSearch` and `showSaveView` props,
  both defaulting to `true`.
- **Keyboard help.** `KeyboardShortcutHelp` is translated, uses the panel
  tokens without a blurred backdrop, takes focus and closes on Escape, and
  lists the keys each page binds (new `withList` and `agent` props; admin
  pages no longer list the agent-only `g` sequences).
- **Layout.** The list column is 340px from lg and 420px from xl, so the
  ticket keeps a usable width at 1024px. On a phone the section tabs stay on
  one line and the ticket header scrolls away with the thread while the
  composer stays docked.

### Added
- **Ticket actions in the agent panel:** Resolve and Reopen buttons; a
  Snooze menu (1 hour, 4 hours, tomorrow, next Monday, or a date and time,
  and Unsnooze) using `escalated.agent.tickets.snooze`/`unsnooze`, or the
  admin routes for admins; reassigning to any agent in the new optional
  `agents` prop on `Escalated/Agent/TicketShow` (`[{ id, name }]`, declared in
  `pages.json`); changing the department; previous and next ticket from the
  list (`Shift K` / `Shift J`); Ticket history in the overflow menu; `z` opens
  Snooze. Tag chips carry a tag icon in the tag's colour.
- `PanelMenu` takes item `icon`s, an optional `filterPlaceholder` (a filter
  box beside the menu) and a default slot for a footer.
- **Rail links match their counts.** When the backend sends `inbox.counts`
  (open tickets), Inbox, Unassigned and All tickets open their lists with
  `open=1`, and views open as `view=<id>` (plus `open=1` unless the view names
  a status). The list says "open" in its subline and offers "Include resolved"
  / "Open only"; "Clear filters" returns to the queue as the rail opens it.
- **Feedback.** Toasts for the backend flash and for ticket actions without
  one, inline send errors and a Sending state in the composer, a skeleton
  while the next ticket loads, a dimmed busy list while a search loads, a
  filtered-empty state with Clear filters, an unread dot, and a check on
  Copy link.
- **Agent status.** The rail footer and a top-bar avatar show the agent's
  status (Online, Away, Offline) with a dot and a menu, whether or not live
  chat is on. It reads the shared `escalated.agent_status` (or
  `escalated.chat_status`), then the browser's last choice, and posts changes
  to `escalated.admin.chat.status` when the host has that route. See
  `docs/agent-panel.md`.
- Semantic panel tokens, set by `theme.panel` in dark and light and each
  overridable by its camelCase name: `--esc-panel-note-{bg,border,text}`,
  `--esc-panel-selected-{bg,border}` (from the accent),
  `--esc-panel-primary-{bg,text}` (accent with a readable text colour),
  `--esc-priority-{low,medium,high,urgent}` and `--esc-sla-{ok,warn,breach}`.
- `useKeyboardShortcuts` accepts two-key sequences such as `'g i'`.

### Changed
- **A lighter, faster composer.** Idle and empty it is 75px instead of 159px
  (one line under the tabs); focus, a draft, files or an open menu open it
  up, and the text box grows with the text up to 40% of the window. Public
  replies say who they go to; internal notes turn the whole composer amber.
  `Ctrl/Cmd Shift Enter` sends and resolves, and both shortcuts are shown on
  the Send button and its menu. Files can be dropped or pasted, and a draft
  can be discarded after a confirmation. At 1280×720 the conversation gets
  483px of height instead of 335px.
- **Agent ticket workspace.** The ticket header is 103px instead of 163px
  (283px with a long subject): the reference shares a row with the actions,
  the subject gets the full width (two lines at most), and status, priority,
  assignee, department and tags sit on one row of quiet controls. The
  conversation is the only main view and scrolls on its own under a fixed
  header, with the composer below it; messages are no longer cards. Customer
  messages, agent replies (accent rule), internal notes (amber, lock) and
  system events (from `ticket.activities`) are told apart, text keeps a
  760px measure, and attachments are compact file chips.
- **The Details, Customer and Related tabs became a customer and details
  panel** beside the conversation (from a 900px pane, so 1920px screens show
  it by default) or over it on demand (`i`, or the header button): customer,
  organization when sent, previous conversations, details and filled-in
  custom fields, related tickets, the knowledge base link and the ticket
  history, in collapsible sections. Plugin slots `ticket.show.sidebar` and
  `ticket.show.context-panel` render inside it.
- **Denser agent inbox.** Rows are 69px instead of 87px and name the
  requester on the first line beside the age; the reference moves next to the
  latest message preview. The four KPI tiles become a single row of filter
  toggles with icons (fire for Urgent, clock for SLA at risk, check for
  Resolved today), and the header is one title line with a short subline and
  a labelled New ticket icon button. At 1280×720 the list shows 7 rows instead
  of 5 (10 instead of 7 at 1440×900).
- **The agent rail is a drawer below 1280px** (was 1024px), so on a tablet
  the list and the ticket get the width. The list column is 360px up to
  1536px, then 400px. Rail items are 28px tall with tighter section spacing.
- **Section tabs in the agent top bar have icons** (Tickets, Dashboard,
  Knowledge base), hidden on phones where the tabs scroll.
- **Agent ticket view.** `Agent/TicketShow` keeps the inbox list beside the
  ticket on wide screens and shows the ticket in a new `TicketDetailPane`: the
  reference with a copy-link button, the subject, an overflow menu (macros,
  custom actions, merge, snooze, copy link) and a follow star; status and
  priority menus, tag chips with remove and add (the tags endpoint), and the
  assignee with a plain "Assign to me". Tabs: Conversation (oldest first,
  pinned notes on top, internal notes tinted with a lock, attachments as file
  cards), Details (a dense definition list of today's sidebar content),
  Customer (profile, recent tickets, the context panel data and its plugin
  slot) and Related (linked tickets, knowledge base, activity). The new
  `Composer` sits at the bottom: Reply / Internal note, attach, canned
  responses, emoji, bold, italic, link and list, a split Send with "Send and
  set waiting on customer" and "Send and resolve", Ctrl/Cmd Enter, and drafts
  saved per ticket and mode in localStorage. Live chats show the chat thread,
  chat composer and chat action bar instead; light agents get internal notes
  only. Shortcuts: `r`, `n`, `s`, `p`, `f`, `a` (assign to me), `e`
  (resolve), and the page's actions in the command palette. The optional
  `inbox` and `queue` props are accepted here too. `ReplyComposer` and
  `TicketSidebar` are unchanged and still exported.
- **Agent inbox split view.** `Agent/TicketIndex` is a list column (queue
  title and count, stat strip, search, a filter popover holding the existing
  `TicketFilters`, and dense rows with initials, reference, subject, preview,
  age, priority and SLA markers) beside a detail pane that says "Select a
  ticket" until one is opened. `j`/`k` move, `x` selects (the bulk bar is
  unchanged), `Enter` opens, `/` searches; arrow keys move between rows.
  Quick filters move to the queues in the rail. New optional props `inbox`
  and `queue` are documented in `docs/agent-panel.md`; a backend that sends
  neither gets the same list without counts, views or stats.
- **Agent panel shell.** Pages under `/agent` now use a rail and top bar in the
  same family as the admin panel instead of the old top navigation. The rail
  lists the workspace queues (Inbox, Unassigned, All tickets), saved views and
  live chats; the top bar has the section tabs (Tickets, Dashboard, Knowledge
  base when it is enabled) and a search button that opens a command palette
  (Cmd K / Ctrl K: open a ticket by reference, search tickets, run actions).
  `g i`, `g u` and `g a` go to the three queues. Counts and views appear when
  the backend sends the optional `inbox` page prop (documented with the inbox
  redesign); without it the rail shows the queues without numbers. The admin
  layout is unchanged. `EscalatedLayout` takes a new optional `fullBleed` prop
  for pages that lay out their own panes.
- **README.** The demo GIF opens on Pinecone, a made-up notes app, and
  then shows the redesigned agent panel (#230, #233); the social image shows
  the new agent inbox (#234).
- The widget bundle (`dist/widget/escalated-widget.js`) is rebuilt with
  Vue 3.5.44. The widget's source did not change.

### Security
- Dev dependencies only; nothing here ships in the package (its one runtime
  dependency is `@escalated-dev/locale`).
  - `npm audit fix` moves `follow-redirects` to 1.16.2 (GHSA-mrwp-f3q8-3g9p)
    and `joi` to 18.3.1 (GHSA-4528-x5fx-h6hg).
  - `eslint` 10.14, `eslint-plugin-vue` 10.12, `eslint-plugin-storybook` and
    Storybook 10.6.5, `@vue/test-utils` 2.5.1: the latest releases of the
    packages that pull in `minimatch` and `glob`.
  - Even those latest releases still ask for `minimatch` ^10 and `glob` ^13,
    so npm `overrides` pin `minimatch` ^11.0.3 (GHSA-g3hv-75wg-m249) and
    `glob` ^14.0.3 (GHSA-3g3m-2fjr-6pw4). Their consumers (`eslint`,
    `@eslint/config-array`, `@typescript-eslint/typescript-estree`,
    `editorconfig`, `js-beautify`) only use `Minimatch#match`, `minimatch()`,
    `escape()`, `globSync()` and `hasMagic()`, which the new majors keep.
    Drop the overrides once those packages depend on the patched majors.

## [0.12.7] - 2026-10-30

### Added
- **Plugin widget badges** (plugin contract, "Badges"). The agent dashboard
  shows `escalated.plugins.dashboardWidgets[].badge` (a number or a string)
  next to the widget's title; a widget without a title shows the badge alone,
  labelled with its component for screen readers. `null`, a missing key, an
  empty string and `0` show nothing. Plugin menu items' `badge` in the admin
  nav uses the same rules, through the new exported `PluginBadge` component.
- **Configurable access features** (ADR `2026-10-29-configurable-access-features`;
  escalated-laravel #271, #273, #274).
  - The admin nav hides **Roles** when the shared prop
    `escalated.features.roles_permissions` is `false` (the switch is off and the
    Roles screens answer 404). When it is `true`, Roles also needs the
    `role.view` permission. Backends that do not send the flag keep the link.
  - `Admin/Users/Index` takes an optional `roles` prop (`[{id, name, slug}]`,
    sent only while roles & permissions is on) and reads each user row's
    `roles` (slugs). It then shows a Roles column with a checkbox per role;
    changing one saves the user's whole set with
    `PUT route('escalated.admin.users.roles', user.id)` and
    `{"role_ids": [...]}`. Without the prop the page is unchanged.
  - `Admin/Settings/SsoSettings` takes an optional read-only `endpoints` prop
    (`login`, `sp_entity_id`, `metadata`, `acs`, `oauth_redirect`,
    `jwt_callback`) and shows each URL the backend sends in an
    "Identity Provider Endpoints" card, so the admin can register the app with
    the IdP. Without the prop there is no card.
  - `Admin/Settings/TwoFactor` takes an optional `required` prop. Every staff
    user sees whether two-factor is required for all staff; an admin with
    `settings.manage` gets a switch that posts
    `{"two_factor_required": true|false}` to
    `route('escalated.admin.settings.update')`. Without the prop there is no
    card. The backend's settings route must accept that single key on its own
    (escalated-laravel does from the release after 2026-10-29).
- `pages.json` lists the new optional props.

### Security
- Dev dependency `happy-dom` bumped to 21.0.4 (GHSA-834v-8h66-3h79). Test-only; not shipped in the package.
- The packaged-consumer contract check (`npm run test:inertia`) tolerates
  GHSA-gcqx-w48m-w2h4 (deepmerge, no patched release) for the Inertia 1
  adapter only: it comes from `@inertiajs/core` 1.x, not from this package.
  Any other advisory still fails the check.

## [0.12.6] - 2026-10-22

### Fixed
- **Live chat transfer did nothing.** `Agent/TicketShow` never gave
  `ChatActionBar` a transfer endpoint, so picking a department in the Transfer
  menu posted nothing on any backend. It now passes
  `route('escalated.admin.chat.transfer', ticket.chat_session_id)` (the name
  escalated-laravel serves it under). If the host's `route()` helper does not
  know that name (it throws, or a shim returns `'#'`), the bar gets no endpoint
  and behaves as before.
- `ChatActionBar` now posts the transfer body backends read,
  `{"agent_id": id}` or `{"department_id": id}`, instead of `{"type", "id"}`
  (which escalated-laravel rejected with 422). The `transfer` event still
  carries `{type, id}`.
- **Live chat End Chat did nothing on the server.** `Agent/TicketShow` never
  gave `ChatActionBar` an end endpoint either, so confirming End Chat only
  reloaded the page and the session stayed live. It now passes
  `route('escalated.admin.chat.end', ticket.chat_session_id)`, with the same
  fallback (no endpoint, behaves as before) when the host does not know the
  name. The bar posts an empty JSON object (`{}`), since the endpoint takes no
  fields, and now emits `end-chat` after the request settles instead of before
  it, so a parent that reloads on the event sees the ended session. Listeners
  still receive the session id.

## [0.12.5] - 2026-10-22

### Added
- `Admin/Users/Index` accepts an optional `notice` string prop. When a backend
  sends it (escalated-nestjs does when the host has not configured a user-list
  hook), the page shows it as an informational message above the table, in
  place of "No users found.". The text is server-provided and shown as given
  (escaped, not translated). Pages rendered without `notice` are unchanged.

## [0.12.4] - 2026-10-22

### Added
- **Business hours schedule** select on `Admin/SlaPolicies/Form` and
  `Admin/Departments/Form`. Shown only when the backend passes a `schedules`
  prop (`[{ id, name }]`); options are "Use the default" (`null`) and each
  schedule, posted as `business_schedule_id`. Business-hours SLA deadlines use
  the policy's schedule, else the ticket department's, else the default one.
  Pages rendered without `schedules` look and post exactly as before, so a
  backend without schedules never receives the field.
- `Admin/Webhooks/Form` supports backends that no longer send a webhook's
  signing secret. When the `webhook` prop has `has_secret`, the secret field
  starts blank, says "A secret is set. Leave blank to keep it." and offers
  **Remove secret**, which posts `clear_secret: true` (with **Keep secret** to
  undo). The form then always posts `clear_secret`. Backends that still send
  `secret` see no change: the field is filled in, posted back as it is, and
  `clear_secret` is not sent.
- `Admin/Settings/SsoSettings` says when a JWT shared secret or OAuth client
  secret is stored (the backend sends it as a mask such as `********`). Leaving
  the field as it is posts the mask back, which keeps the stored secret.

## [0.12.3] - 2026-10-20

### Fixed
- The widget kept none of its script settings when `embed.js` was placed in
  the page `<head>`: it read `document.currentScript` only after
  `DOMContentLoaded`, when it is already `null`, so requests went to the
  wrong site. The script element is now captured while the script runs, with
  `script[src*="/widget/embed.js"]` as a fallback (#207).
- Pressing Enter or Tab while a mention search was still pending could insert
  an agent from the previous, stale result list. Keys are now held until the
  results for the current query arrive (#207).
- Ticket list accent colours fall back to the light preset when the host sets
  no `theme.panel`, and `Guest/Create` only offers the lookup form when both
  `lookup_url` and `verification_url` are present (#207).

## [0.12.2] - 2026-10-19

### Added
- The widget hides its **Check Status** tab when `/config` returns
  `status_lookup_enabled: false`, for backends that do not offer verified
  guest lookup. Backends that omit the flag keep the tab.

## [0.12.1] - 2026-10-18

### Added
- **Embed the widget on other sites.** A standalone bundle
  (`dist/widget/escalated-widget.js`, exported as
  `@escalated-dev/escalated/widget`) that backends serve at
  `{widgetPath}/embed.js`. Loaded from there, it finds its backend without
  `data-base-url`. Host parameters set from `data-*` attributes or
  `window.EscalatedWidget`: inline mode for an on-page support form, a tab
  subset and default tab, a preselected or locked department, visitor prefill,
  title and greeting, open on load, a hidden launcher, and metadata sent with
  tickets and chats when `/config` returns `accepts_metadata: true`. A
  JavaScript API (`open`, `close`, `toggle`, `identify`, `setMetadata`,
  `setDepartment`, `mount`, `destroy`) and an `escalated:widget-ready` event.
  See `docs/embedding-the-widget.md`.
- `Escalated/Admin/Settings` shows a **Sites that can embed the widget** field
  (`widget_allowed_origins`) when the backend supports it, and the embed
  snippet now uses an absolute script URL.

### Fixed
- `window.EscalatedWidget.open()` and `close()` now drive the widget's own
  state instead of toggling a CSS class that the next render removed.
- The widget starts on the first tab it can show, instead of an empty panel
  when the knowledge base is off.
- Mention suggestions ignore stale searches, IME composition and key events
  another control already handled are respected, queued socket events after a
  literal unsubscribe are dropped, chat typing indicators are throttled per
  session, and report exports show errors instead of downloading a failed
  response (#195).

## [0.12.0] - 2026-10-08

### Added
- **Verified guest access.** `Escalated/Guest/Create` accepts optional
  `verification_url` and `lookup_url` props. With them, the ticket and chat
  forms request an eight-digit email code before posting, and a separate form
  verifies a mailbox to find existing tickets by tracking or ticket reference
  and renew private links. `Guest/Show` displays
  `ticket.guest_access_expires_at` when supplied. The built-in widget enables
  the same flow when `/config` returns `guest_verification_required: true`,
  and widget status reads send the returned grant as a Bearer header (#186).
- **Account-scoped realtime channels.** Backends with account isolation can
  share `escalated.broadcasting.channel_prefix` through Inertia. Ticket, agent,
  chat and presence subscriptions use that namespace, leave the old channels on
  an account switch, and ignore stale socket callbacks and polling responses.
  `PresenceIndicator` takes a `channelPrefix` prop; `useRealtime` and `useChat`
  accept `channelPrefix` as a string, ref or getter (#184).
- **Backend settings capabilities.** `Escalated/Admin/Settings` accepts optional
  `supported_settings` and `update_url` props, so a backend shows and submits
  only the settings it implements. Validation errors are rendered (#185).

### Fixed
- Guest forms clear drafts, email proofs and lookup results when the tenant
  namespace (`channel_prefix`) or the lookup endpoint changes at the same URL,
  and discard private responses that arrive after the change (#187).
- The settings page resets its values and pending requests when Inertia reuses
  it for another account, so credentials typed for one account cannot be
  submitted to another account's settings endpoint (#185).

### Security
- Patched vulnerable transitive dependencies (brace-expansion, Joi,
  postcss-selector-parser, source-map-js, shell-quote) (#188).

### Upgrading
- Every new prop and capability is optional. A backend that sends none of them
  keeps the 0.11 behaviour: no email-code step, the plain `escalated` channels,
  and the full settings form posting to the Laravel named route.
- **Ship this version before turning the backend features on.** A backend that
  requires guest email verification (escalated-laravel 1.9) or uses
  account-scoped channels needs these forms and subscriptions in the browser
  first, or guest ticket creation and realtime updates stop working.
- Hosts pinning `^0.11.x` must widen the range to `^0.12.0`; npm caret ranges
  on 0.x do not cross minor versions.
- `channel_prefix` is a namespace, not authorization: the backend must still
  authorize every private and presence channel join. Hiding a setting with
  `supported_settings` is not authorization either; validate the allowlist on
  the server.
- Raw `useRealtime().listen(channel, event, callback)` still treats `channel`
  literally and is not prefixed.

## [0.11.10] - 2026-09-27

### Fixed
- **The database settings page was wider than a phone** when a connection
  had a long database value (a SQLite path, a long host): the summary grid
  grew to fit it and the connection list never wrapped it. Both wrap now.
- **Its "Use this connection" button had no background**: it used an
  undefined `--esc-accent` token. It now uses the panel accent.
- **Ticket references, row focus, checkboxes and the active quick-filter tab
  were fixed blue and indigo in light mode**, so a host's panel theme never
  reached them. They now use the panel accent and active tokens.

## [0.11.9] - 2026-09-27

### Fixed
- **The admin and agent panels were desktop-only.** At a phone width every
  panel screen was 460-1093px wide: the 256px admin sidebar never folded
  away, the agent top nav ran off the screen with Back to App wrapped over
  three lines, and the Tickets table overflowed even a 1024px window. Below
  1024px the admin sidebar is now a drawer behind a menu button, and the
  agent nav folds into a menu. Every panel table scrolls sideways inside its
  card, with a shadow on the edge that has more, instead of widening the
  page; report, ticket and audit-log toolbars wrap.
- **The agent Dashboard link was highlighted on every agent page**, since
  every agent URL starts with its href. It now matches only the dashboard.
- **Audit log entries were near-invisible on a light panel.** They used fixed
  dark-mode colours; they now take the panel tokens.

### Added
- **Panel theme hooks** for the pieces a host most often brands:
  `activeText` (current nav item), `headerBg` and `headerText` (admin top bar
  and agent top nav) and `logoTileBg`/`logoTileFg` (the square behind the
  logo). Each is optional and falls back to the token it replaces. Panel
  theming, including the existing tokens, is now documented in
  `docs/theming.md`.

## [0.11.8] - 2026-09-26

### Fixed
- **Custom object records could not be added or edited.** `Admin/CustomObjects/Records`
  kept each record's field values in a form field named `data`, which is one of
  `useForm`'s own methods. Inertia logged a conflict error on every visit to the
  screen, and filling in a record assigned over the method the form submits with.
  The values now live under `values` and are sent as `{ data }`, the body every
  backend validates, so nothing changes on the wire.

## [0.11.7] - 2026-09-14

### Added
- **`pages.json` now publishes the props each page reads**, alongside the names
  it already published, and which of those the component declares required.

  The names let a backend catch a page that renders into nothing. The props are
  the same fault one level down, and the one nothing could see: a backend that
  sends `data` to a component reading `period_days` renders the chrome and no
  content, on a 200 — and an empty report reads as a quiet week rather than a
  wiring fault. Twenty-seven report screens across four backends are in exactly
  that state today.

  Read out of the compiler's own binding metadata rather than matched out of
  the source, so a `defineProps` spread over lines, given types, or written as
  an array still reports what Vue will actually accept.

## [0.11.6] - 2026-09-13
## [0.11.6] - 2026-09-13

### Fixed
- **The workflow builder sent a shape no backend reads.** It posted
  `trigger: 'ticket_created'`, conditions as `{match, conditions}` and actions as
  `{type, config}`. Every backend engine evaluates `trigger_event` with dotted
  names (`ticket.created`), conditions as `{all: [...]}` or `{any: [...]}`, and
  actions as `{type, value}`. So a workflow built here failed validation on
  Laravel, and wherever it did save it could never match an event.

  The builder now sends the body fixed in escalated-developer-context
  `domain-model/workflow-admin-contract.md`. It still opens workflows stored in
  the older shapes, including Laravel's `{match, rules}`, and saves them back in
  the new one.
- **The builder offers what the backend can actually do.** `Form` hands the
  `trigger_events`, `action_types` and `operators` a backend sends to the
  builder, in any of the three shapes the contract allows, instead of swallowing
  them. Without them it offers the contract's defaults: five triggers, the core
  action catalog and twelve operators. Operators no backend evaluates (`in`,
  `matches`) and fields no backend resolves (`type`, `assigned_agent`,
  `reply_count`, `custom_field`) are gone.
- **The workflows list showed every workflow as disabled.** It read `active`,
  and backends send `is_active`. Toggling now POSTs to the toggle route, which
  is a POST everywhere, where it used to PUT. Reordering sends `workflow_ids`.

## [0.11.5] - 2026-09-12

### Added
- **`Error.vue`**, the refusal and not-found screen. `escalated-rails` renders
  `Escalated/Error` for every 403 and 404 inside the panel and no component has
  ever existed behind it, so a refusal arrived as a blank page — and a refusal
  that says nothing is indistinguishable from a bug.

  It takes the `status` and the backend's already-translated `message`, and
  falls back to its own wording when a status arrives bare. Like the two-factor
  challenge it does not use `EscalatedLayout`: the usual reason to be here is
  having been refused, and the layout's navigation is a list of places the
  viewer may equally not be allowed to go. The way back is rendered only when
  the backend says where that is, since a host mounts Escalated under its own
  prefix and this page is reached without a layout to resolve one.

## [0.11.4] - 2026-09-12
## [0.11.4] - 2026-09-12

### Added
- **`Auth/TwoFactorChallenge.vue`**, the post-login two-factor challenge.
  `escalated-adonis` has been rendering `Escalated/Auth/TwoFactorChallenge` with
  no component behind it, so the challenge screen was blank — and a blank
  challenge is not a locked door, it is a dead end for anyone with 2FA enabled.

  It deliberately does not use `EscalatedLayout`: the sign-in is not finished at
  that point, and nothing on the page should suggest access that has not been
  granted. A TOTP code and a recovery code post to the same endpoint, and only
  the field in use is sent, so a blank companion field cannot read as an attempt
  with an empty code.

## [0.11.3] - 2026-09-12
## [0.11.3] - 2026-09-12

### Fixed
- **`pages.json` was not in the published package.** `files` listed only `src`,
  so the manifest every backend is meant to check its own page names against was
  exported, documented, and absent from the tarball. `exports` and `files` are
  independent lists and nothing compares them, so `npm publish` said nothing.

  `tests/packaging.test.js` now reads the real file list from
  `npm pack --dry-run --json` and fails if any path named in `exports` is not in
  it.

## [0.11.2] - 2026-09-12
## [0.11.2] - 2026-09-12

### Added
- **`resolveEscalatedPage()`**, so a page name with no component behind it says
  so. Inertia resolves an unknown name to nothing: Vue renders nothing and the
  panel comes up blank on a 200 response, which reads as a permissions problem
  or an empty dataset. It is how four screens shipped blank. The resolver throws
  in development, naming what was asked for and the nearest thing that exists,
  and in production logs the same message rather than rendering an empty page.

  ```js
  createInertiaApp({
      resolve: (name) =>
          resolveEscalatedPage(name, () =>
              resolvePageComponent(`./Pages/${name}.vue`, import.meta.glob('./Pages/**')),
          ),
  });
  ```

  Suggestions are ranked on path-segment overlap rather than leaf equality —
  nearly every page ends in `Index` or `Form`, so matching on the last segment
  ranks half the package equally.

- **`pages.json`**, the list of every page name this package can resolve,
  generated from `src/pages` and exported at `@escalated-dev/escalated/pages.json`.
  It is what each backend checks its own page names against in CI, which is the
  only place both halves of that comparison are known. `npm run pages:check`
  fails if it has drifted from the components, and CI runs it.

## [0.11.1] - 2026-09-12
## [0.11.1] - 2026-09-12

### Fixed
- **The package could not be published at all.** `@escalated-dev/locale` was
  depended on as a git reference — `github:escalated-dev/escalated-locale#v0.1.8`
  — and npm refuses to fetch git-type packages while publishing:

      npm error code EALLOWGIT
      npm error Fetching packages of type "git" have been disabled

  `npm publish` failed for **v0.10.0 and v0.11.0**, leaving 0.9.0 as the latest
  version on the registry while two releases sat tagged and unpublished. The
  same package is on npm as `@escalated-dev/locale@0.1.8`; it is now depended on
  from there.

  A git dependency is also invisible to Dependabot, so nothing was ever going to
  flag it.

## [0.11.0] - 2026-09-12

### Added
- **Automations screens** (`Admin/Automations/Index.vue`, `Admin/Automations/Form.vue`). Six backends render
  `Escalated/Admin/Automations/*` and this package had no component behind either name, so the screen came up blank —
  Inertia resolves a missing page to nothing rather than to an error. Automations are the time-based half of the admin
  automation surface; Workflows are the event-driven half. They are separate surfaces and both need a screen.

  The form offers only the fields, operators and actions the backend runner actually evaluates. Anything else would save
  cleanly and then silently never match a ticket.

- **Public tickets settings** (`Admin/Settings/PublicTickets.vue`). Rendered by five backends, previously blank. Each
  guest policy mode asks for exactly the value the backend requires alongside it, because a mode saved without its
  companion value is rejected server-side and the field has to be on screen to be filled in.

- **Plugin pages** (`Plugin/Page.vue`). A plugin declares a route on the backend and a component on the frontend, and
  this is where the two meet. Two backends render `Escalated/Plugin/Page`; with nothing behind the name, every plugin
  page was blank — and blank in the same way whether the plugin was installed on the frontend or not. It now resolves
  the registered component, and names what is missing when there is none.

- **`Admin/Workflows/Form.vue`**, the name the backends render for the workflow editor. `Builder.vue` is the editor and
  takes exactly these props; the name simply had no page behind it.

- **`scripts/audit-page-parity.py`**, which compares every page name the backends render against the components this
  package ships. That comparison is the only way to see this class of bug: the request succeeds, the tests pass, and the
  screen is empty.

- **An `Automations` entry in the admin navigation.** The screen the backends render had no way in.

### Changed
- **Test runner on vitest 5**, with `@storybook/*` 10.6 and happy-dom 20.14. The suite runs in roughly half the time.
- **`.gitattributes` normalising line endings.** Prettier's `endOfLine` defaults to `lf`, so a Windows checkout with
  `core.autocrlf=true` failed `format:check` on files that were perfectly formatted — a failure that appeared only on a
  contributor's machine and never in CI.

## [0.10.0] - 2026-09-11

### Added
- **Database connection settings screen** (`Admin/Settings/DatabaseConnection.vue`). Shows which database Escalated is reading and writing, lists the connections it could use, probes each without committing to it, and switches between them. An unmigrated or unreachable connection is disabled with the reason shown — pointing Escalated at a database with no Escalated tables does not error, it renders an empty panel, which reads exactly like data loss. When `escalated.connection` is pinned in config the form is not rendered at all.

## [0.9.0] - 2026-06-04

### Added
- **Newsletter system admin UI (Wave 0).** Full Vue/Inertia admin surface for the newsletter feature: compose / index / show pages, deliveries table, analytics tiles, dynamic segment-filter builder, list-member table, markdown editor, merge-field dropdown, preview iframe, and supporting components + Storybook stories. (#75)
- `usePermissions()` composable and permission-gated admin navigation — the newsletter nav entry renders only for users holding `newsletters.manage`, matching the backend permission enforcement (escalated-laravel #129). (#96)
- Consume translations from `@escalated-dev/locale` as the canonical base source, with `src/locales/*.json` retained as local plugin overrides that win over central. Public `useI18n().t()` / `$t` API is unchanged.

### Changed
- Newsletter admin pages wired to locale strings (i18n). (#96)

## [0.7.1] - 2026-04-28

### Changed
- `peerDependencies."@inertiajs/vue3"` widened from `^1.0.0 || ^2.0.0` to `^1.0.0 || ^2.0.0 || ^3.0.0`. Host apps on `@inertiajs/vue3` 3.x no longer trip an `npm install` peer-dep conflict. We use only `Link`, `router`, `useForm`, and `usePage` from this package, all stable across the v1/v2/v3 line.

### Fixed
- Widget's API endpoint path is now configurable via `data-widget-path` (on the script tag) / `widgetPath` option (on `createEscalated`). Default stays `/support/widget` for backward compatibility. Unblocks NestJS hosts where the base path isn't `/support`.
- `useChat()` threads the resolved `widgetPath` through all six chat API endpoints; Agent `TicketShow`, `ActiveChatsPanel`, `ChatQueue` read `page.props.escalated?.prefix` to build the right path on the agent side.

## [0.7.0] - 2026-04-05

### Added

- **Ticket type/category support** — ticket type and category in list view, filters, sidebar, and create form
- **Configurable table columns and view tabs** for the ticket queue
- **Advanced search** with expanded ticket search capabilities
- **Panel theming support** via `EscalatedPlugin`, with panel theme tokens migrated across all layouts, CRUD pages, shared components, reports, settings, and ticket pages
- **Light/dark mode** with full light-mode agent panel story, ARIA accessibility across all components, and panel theme preview in Storybook
- **Import wizard** — Vue pages, exports, i18n strings, and Zendesk import adapter plugin with admin nav link
- **Knowledge base pages** — frontend pages, components, and Knowledge Panel in ticket sidebar
- **Automations admin pages** (triggers, rules, categories)
- **Webhooks admin pages**
- **Capacity admin page** with AgentLoadIndicator component
- **Skills admin pages** with SkillTagManager component
- **Side conversations** — SideConversation and SideConversationList components
- **Ticket merging** — TicketMergeDialog component
- **Ticket linking** — TicketLinkPanel and TicketTypeSelector components
- **Custom Fields admin pages**
- **Custom Statuses admin pages**
- **Business Hours admin pages**
- **Audit Log frontend**
- **Agent Roles frontend**
- **Reporting** — dashboard, chart/KPI components, agent productivity metrics, SLA achievement reporting with compliance chart, CSAT settings and report pages
- **Context panel framework** for ticket view
- **Sandbox environment** placeholder page
- **Custom objects** frontend pages
- **Conditional fields** rule builder and visibility logic
- **Advanced email channel settings** page
- **Data retention settings** page
- **Two-factor authentication** frontend components
- **SSO (SAML/JWT) settings** page
- **Collision warning** component and typing indicator for agent collaboration
- **Light agent restrictions** in TicketShow
- **"Powered by Escalated" badge** with admin toggle
- **Storybook and GitHub Actions screenshot workflow** with Playwright tests and auto-generated README images
- **Plugin hooks expansion** for richer extension use cases
- **Consolidated plugins page**, keyboard shortcuts, and presence indicator polish

### Changed

- Migrated all components to panel theme tokens (replacing direct dark-mode branches)
- Updated navigation, exports, and tests for platform parity
- Extracted shared constants, formatting utils, and debounced search into reusable modules
- Screenshots run only on tagged releases in CI
- README updated with WordPress, Filament, React Native, Flutter frameworks and Plugin Development section

### Fixed

- Ticket search reliability improvements
- StatsCard tests updated for panel theme tokens
- Export count test updated for new shared utils, composables, and admin import pages
- Husky pre-commit hook cross-platform compatibility (Windows and Mac/Linux)
- Hero screenshots now transparent with rounded corners

## [0.6.0] - 2025-12-01

Initial public release.
