---
status: accepted
---

# No receipt until the ballot is durable on a second device

A receipt is signed evidence that the platform accepted a ballot, so a ballot lost after its receipt was issued is indistinguishable from one the operator dropped. Receipts are therefore issued only once the ballot is stored durably on a second device, and if a disaster still loses ballots, the platform publishes a signed incident record rather than quietly restoring an older copy. Nightly database dumps are not enough for the poll log. The mechanism is designed in the integrity layer phase.

## Consequences

- An operator with no second device can't issue receipts, so a deployment can leave them off. Its checkpoints and anchors still show that a poll log was never rewritten, but not that every ballot got into it. So its polls record as a trust point that the operator puts every ballot it accepts in the poll log ([threat model §5](../threat-model.md#5-trust-points)).
