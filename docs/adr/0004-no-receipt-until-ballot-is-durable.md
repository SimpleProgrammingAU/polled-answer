---
status: accepted
---

# No receipt until the ballot is durable on a second device

A receipt is signed evidence that the platform accepted a ballot, so a ballot lost after its receipt was issued is indistinguishable from one the operator dropped. Receipts are therefore issued only once the ballot is stored durably on a second device, and if a disaster still loses ballots, the platform publishes a signed incident record rather than quietly restoring an older copy. Nightly database dumps are not enough for the ballot log. The mechanism is designed in the integrity layer phase.
