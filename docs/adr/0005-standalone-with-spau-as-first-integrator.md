---
status: accepted
---

# Standalone, with SPAU as the first integrator

Polled Answer is not an API on the `simpleprogramming-com-au` platform, although the other APIs on the same server are. A platform API depends on the private `@spau/api-kit` and on SPAU `auth`, so third parties could not deploy it. Voters are not SPAU users, so every route a voter uses would have to be a public route, which the platform caps at 20 fixed paths with tight per-address rate limits. And taking organiser identity from SPAU `auth` would bring `auth`, the portal and everything sharing `db-net` with it into the certification scope. SPAU's clients reach Polled Answer instead through a thin `spau-api-polls` on the platform, which holds an integrator key and acts for them. Voters enrol and vote with Polled Answer directly.

## Consequences

- From phase 5 until the production server is rebuilt on new hardware, polls are kept in the Postgres that its other applications share, which puts Polled Answer on `db-net`. A certification in that time would take in everything on `db-net`, so the polls move to a Postgres of Polled Answer's own before any certification. Sharing means one Postgres to upgrade, back up and watch, and moving takes only a dump and a restore, so KAN-534 chose to share until then.
- What third parties can deploy is the API, and the packages it's built from. The website has a licence of its own, which doesn't let them run it (ADR 0019).
