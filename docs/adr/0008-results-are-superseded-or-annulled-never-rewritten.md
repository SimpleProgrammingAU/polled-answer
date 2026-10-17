---
status: accepted
---

# A tallied result is superseded or annulled, never rewritten

Once a poll is Tallied, its result changes only by an amendment in its poll log, and the earlier result stays there beside it. There are two such amendments:

- a **recount**, which the operator makes for every poll an engine bug affected, without needing the organisation's consent;
- an **annulment**, which an organiser in the poll's organisation makes with a reason, moving the poll to Annulled while its count stays published.

The frozen rules name each voting method's spec version, and each result records the engine version that produced it. So a recount corrects only the engine's mistakes. An error in a spec is fixed by a new spec version and causes no recount, because each poll was counted correctly under the version its rules froze. The operator never annuls a poll: it publishes an incident record, and the organisation decides.

## Considered Options

- **Never nullify a result; the organisation runs a new poll instead**: rejected. Organisations do declare results void, and if that happened outside the poll log, its history would show a result that no longer stands.

## Consequences

Verifiers must follow a poll log's amendments to find which result stands, and still be able to check every superseded result.
