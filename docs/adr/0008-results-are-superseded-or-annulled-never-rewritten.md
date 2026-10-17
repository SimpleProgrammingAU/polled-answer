---
status: accepted
---

# A tallied result is superseded or annulled, never rewritten

Once a poll is Tallied, its result changes only by an amendment in its poll log, and the earlier result stays there beside it. There are two such amendments:

- a **recount**, which the operator makes, without needing the organisation's consent, for every poll counted by an engine version with a bug in that poll's voting method. The operator publishes the bug with its fix, naming the engine versions affected;
- an **annulment**, which an organiser in the poll's organisation makes with a reason, signed with their passkey unless they act through an integrator, moving the poll to Annulled while its count stays published.

The frozen rules name each voting method's spec version, and each result records the engine version that produced it. So a recount corrects only the engine's mistakes. An error in a spec is fixed by a new spec version and causes no recount, because each poll was counted correctly under the version its rules froze. A recount never changes a poll's state, so an annulled poll is recounted like any other and stays Annulled. The operator never annuls a poll: it publishes an incident record, and the organisation decides.

## Considered Options

- **Never nullify a result; the organisation runs a new poll instead**: rejected. Organisations do declare results void, and if that happened outside the poll log, its history would show a result that no longer stands.

## Consequences

Verifiers must follow a poll log's amendments to find which result stands, and check every result, superseded or not, under the engine version that produced it. That is also how a poll's audience catches a false fix: rerunning both versions shows what the recount changed, and the fix can be checked against the spec. So every engine version stays published, and the verifier must be able to run any of them, which its dependency rule, allowing one `@polledanswer/engine`, doesn't yet do.

A recount of a poll with encrypted ballots (phase 7) that needs a new decryption, such as a homomorphic tally computed wrongly, needs a quorum of guardians, so the operator can't make it alone.
