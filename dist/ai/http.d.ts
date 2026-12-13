/**
 * Entry `pixiful/ai/http`: the transport helpers the built-in adapters use, for
 * third-party providers. `http()` (no cookies, cache, redirects or referrer;
 * status → AiError; key redaction), `poll()` for paid jobs (free reads retried,
 * remote cancel on abort), `sleep()`, `fail()`, AiError, isAiError and redact().
 * See docs/architecture/public-api.md §9, "Writing a provider".
 */
export { AiError, fail, http, isAiError, poll, redact, sleep } from "./ai-http.js";
export type { HttpFailure, HttpOptions, HttpRequest, PollOptions } from "./ai-http.js";
