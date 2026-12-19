---
status: accepted
---

# The sandbox's limits are part of the API's contract, and each address is limited by what it costs

Anyone can ask the sandbox to count, with no account or key, and a small request can cost a great deal: before it had limits, a 10 KB one took 31 seconds to count. So every request it accepts has a known worst cost. At most 50 options, 10,000 ballots, 100 characters in an option's identifier, 10 sets of rules in a comparison and a 512 KB body keep the slowest to a few seconds and the largest answer to a few megabytes. These limits are in the OpenAPI document, so they're the same in every deployment, and from 1.0.0 lowering one is a breaking change.

Each address also has a budget for each minute, of requests, of time spent counting and of answers sent. A class shares its school's address and makes many requests that each cost almost nothing, where one caller who wants to stop the server needs only a few of the most expensive. No limit on requests alone suits both, so an address is limited by what its requests cost as well as by how many it makes.

Addresses whose counts are waiting take turns, so a small count never waits behind all of somebody else's large ones.

The API applies all of this itself, since anyone can deploy it without our nginx (ADR 0005).

## Considered Options

- **100 options**: rejected. The slowest request would take more than twice as long, and its answer would be about four times as large. Raising a limit later breaks no client.
- **Limits that each deployment sets**: rejected. The OpenAPI document, which is committed, couldn't give them, and a client written against one deployment would fail against another.
- **Only a limit on requests**: rejected. One low enough to stop an attacker, about 20 a minute, would stop a class of 30 at once.
- **Limits in nginx as well**: rejected. Two sets of numbers would have to agree, and nginx's refusals wouldn't have the API's error body.

## Consequences

- The slowest request allowed, a comparison under 10 sets of Schulze's rules, took 2.1 seconds and fitted in a heap of 24 MB, and the largest answer was about 3 MB, measured on 2026-12-19 at commit `5338d8b` on a development workstation (an i5-9600KF with 32 GB).
- The sandbox takes an option's identifier of up to 100 characters, which narrows ADR 0017. Phase 5 decides the limits on a real poll.
- A poll with more options or ballots than the limits can't be counted in the sandbox, such as a Senate election, or Alaska's 2022 special election with all of its ballots.
- The budgets are kept in memory, for each address, so restarting the API resets them, and a deployment of several processes would need to share them.
- Many addresses at once can still use up the counting time. The API then refuses counts, but goes on answering everything else.
