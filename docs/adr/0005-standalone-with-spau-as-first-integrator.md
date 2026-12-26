---
status: accepted
---

# Standalone, with SPAU as the first integrator

Polled Answer is not an API on the `simpleprogramming-com-au` platform, although the other APIs on the same server are. A platform API depends on the private `@spau/api-kit` and on SPAU `auth`, so third parties could not deploy it. Voters are not SPAU users, so every route a voter uses would have to be a public route, which the platform caps at 20 fixed paths with tight per-address rate limits. And taking organiser identity from SPAU `auth` would bring `auth`, the portal and everything sharing `db-net` with it into the certification scope. SPAU's clients reach Polled Answer instead through a thin `spau-api-polls` on the platform, which holds an integrator key and acts for them. Voters enrol and vote with Polled Answer directly.

## Consequences

- Until the production server is rebuilt, Polled Answer's polls are in the Postgres that the server's other applications share, on `db-net`. A certification then would take in everything on `db-net`, so the polls move to a Postgres of Polled Answer's own before one. Sharing until then means one Postgres to upgrade, back up and watch, and KAN-534 chose it because moving takes only a dump and a restore.
