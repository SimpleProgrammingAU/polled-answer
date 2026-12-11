---
status: accepted
---

# JSON Schema, not Zod, is the source of truth

The shapes of the API's requests and responses, and later of traces and records, are written once as JSON Schema, built with TypeBox. Everything else is derived from them: Fastify's validation and serialisation, the OpenAPI document and the TypeScript types. JSON Schema is language-neutral, so a verifier written in another language, and a certification auditor, work from the same definitions as the API rather than from TypeScript code.

## Considered Options

- **Zod**, which SPAU's APIs use: rejected. Its schemas are TypeScript values, so other languages would need them converted, and the converted copy would become a second source of truth.

## Consequences

Polled Answer's API code differs from SPAU's, which validates with Zod on Hono. Code moving between them is rewritten rather than copied.

ADR 0015 amends this for trace and record schemas: they're written by hand as JSON, in a package with no dependencies, so that the engine and the verifier can read them.
