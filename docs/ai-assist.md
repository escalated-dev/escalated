# AI assist (frontend contract)

AI assist lets agents draft a reply, summarize a ticket and rewrite their own
text with an AI provider the admin connects. It is off until an admin turns it
on, and nothing is sent to a provider before an agent clicks one of the
buttons. The backend does all provider calls; the browser never sees an API
key.

This page is what a backend has to send and answer for the screens in this
package to work. The backend side (settings, drivers, prompt, logging) is
described in each backend's own docs, for example `docs/ai-assist.md` in
escalated-laravel.

## Agent ticket page

`Escalated/Agent/TicketShow` takes an optional `ai` prop:

```json
{ "enabled": true, "features": { "suggest_reply": true, "summarize": true, "rewrite": true } }
```

Send `null` (or leave it out) while AI assist is off or has no usable
connection. With `null` the page shows nothing new.

For each feature that is on, the page calls the named route through `route()`
when the host has it, or the path below the Escalated prefix when it does not:

| Feature | Route name | Fallback path | Answer |
| --- | --- | --- | --- |
| Suggest reply | `escalated.agent.tickets.ai.suggest-reply` (ticket reference) | `POST {prefix}/agent/tickets/{reference}/ai/suggest-reply` | `{ "draft": "..." }` |
| Summarize | `escalated.agent.tickets.ai.summarize` (ticket reference) | `POST {prefix}/agent/tickets/{reference}/ai/summarize` | `{ "summary": "..." }` |
| Rewrite | `escalated.agent.ai.rewrite` | `POST {prefix}/agent/ai/rewrite` with `{ text, action, language? }` | `{ "text": "..." }` |

`action` is one of `improve`, `shorten`, `formal`, `friendly`, `proofread`,
`translate`; `language` is free text and only sent with `translate`.

Errors: answer `422` with `{ "message": "..." }` for a provider error (the
message is shown to the agent as it is), `429` when the agent is over the rate
limit, and `404` while AI assist or the feature is off.

What the agent sees:

- **Suggest reply** in the composer toolbar (reply mode only). The draft
  replaces the text in the box and is never sent on its own.
- **Rewrite** menu in the composer toolbar (reply and note). "Translate to..."
  asks for the language first.
- **Undo** appears after either one and puts back the text that was there.
- **AI summary** at the top of the ticket sidebar. Nothing is requested until
  the agent clicks Summarize, and the summary is not saved.

## Admin page

`Escalated/Admin/Settings/AiAssist` with props:

| Prop | Shape |
| --- | --- |
| `settings` | Every `ai_*` setting, typed: `ai_enabled`, `ai_default_connection_id`, `ai_feature_suggest_reply`, `ai_feature_summarize`, `ai_feature_rewrite`, `ai_instructions`, `ai_include_internal_notes`, `ai_include_customer_email`, `ai_knowledge_base`, `ai_max_output_tokens`, `ai_temperature`, `ai_requests_per_minute`, `ai_log_content` |
| `connections` | `[{ id, name, driver, base_url, model, is_active, api_key_set }]`, never the key |
| `drivers` | The drivers the backend supports, e.g. `["openai_compatible", "anthropic"]` |
| `usage` | The last 100 requests, newest first: `[{ id, created_at, agent, feature, connection, model, input_tokens, output_tokens, duration_ms, status, error }]` |

The page calls these routes (fallback paths are under
`{prefix}/admin/settings/ai`):

| Route name | Method and path | Body | Answer |
| --- | --- | --- | --- |
| `escalated.admin.settings.ai.update` | `POST /` | the settings | redirect back |
| `escalated.admin.settings.ai.connections.store` | `POST /connections` | `{ name, driver, base_url, api_key, model, is_active }` | redirect back |
| `escalated.admin.settings.ai.connections.update` | `PUT /connections/{id}` | same, plus `clear_api_key`; a blank `api_key` keeps the saved key | redirect back |
| `escalated.admin.settings.ai.connections.destroy` | `DELETE /connections/{id}` | | redirect back |
| `escalated.admin.settings.ai.test` | `POST /test` (JSON) | `{ connection_id?, driver, base_url, api_key, model }` | `{ ok, message }` |
| `escalated.admin.settings.ai.models` | `POST /models` (JSON) | `{ connection_id?, driver, base_url, api_key }` | `{ models: [...] }` or `422 { message }` |
| `escalated.admin.settings.ai.usage` | `GET /usage` (JSON) | | `{ data: [...] }` |

The Settings page links to the AI assist page only when `route()` knows
`escalated.admin.settings.ai`, so a backend without the feature shows no link.

Presets fill the driver and base URL of a new connection (`src/utils/aiAssist.js`):
OpenAI, Anthropic, OpenRouter, Google Gemini, Mistral, Groq, DeepSeek, xAI,
Ollama, LM Studio and Custom. Presets for drivers the backend does not list in
`drivers` are hidden.

## Strings

English strings are under `ai_assist.*` in `src/locales/en.json`. Other
locales fall back to English until they are translated.
