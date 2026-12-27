# Deploying Polled Answer

How to run your own Polled Answer, for its [operator](../GLOSSARY.md). It needs nothing but this repository, Docker and Git ([ADR 0005](adr/0005-standalone-with-spau-as-first-integrator.md)).

For now, a deployment is the HTTP API alone: the voting methods, the scenarios and the sandbox, which counts ballots and keeps nothing. There's no database to run or back up until the polls of [phase 5](roadmap.md#phase-5-polling-api). The website at `polledanswer.com` won't be part of a deployment, since [its licence](../packages/design-system/LICENSE.md) doesn't let others run it ([ADR 0019](adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md)). So from phase 5, a deployment needs pages of its own for its voters.

## What you need

- A server or computer with an x86-64 or 64-bit ARM processor. The API uses about 50 MB of memory when nobody's asking for anything, and about 250 MB while it counts the largest requests it takes. It can't use more than 1 GB.
- [Docker](https://docs.docker.com/engine/install/) 28 or later, with Compose, which comes with it. Before 28, other computers on the same network could reach a port that's meant for this one alone.
- Git.
- For anyone else to use it, a domain name and an [HTTPS proxy](#https).

## Starting

```sh
git clone https://github.com/SimpleProgrammingAU/polled-answer.git
cd polled-answer
cp .env.example .env
docker compose up --detach --build --wait
```

The last command builds the API's image from the clone, starts it, and waits until it answers. The first build takes a few minutes, most of them downloading. Then ask it for something, as `curl` does:

```sh
curl http://127.0.0.1:3000/health
curl http://127.0.0.1:3000/v1/methods
```

The first answers `{"status":"ok"}`, and the second lists the voting methods. The [API conventions](api-conventions.md) say how the API behaves.

The API starts again by itself after a crash or a restart of the computer, unless you stopped it.

A clone starts on `main`, the newest code, which suits trying it out. On a server, run a version that was released instead ([Choosing a version](#choosing-a-version)).

## Settings

They're in `.env`, which starts as a copy of [`.env.example`](../.env.example). After a change, run `docker compose up --detach --wait`.

| Setting           | Change it when                                                                                                                                                                                                 |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`            | Something else on the computer uses port 3000.                                                                                                                                                                 |
| `TRUSTED_PROXIES` | There's another proxy in front of yours, such as a CDN, or the API [isn't only reached from this computer](#a-proxy-on-another-computer). The default covers both of the proxies [this guide sets up](#https). |

A setting that's left out or blank has the default that `.env.example` gives. So to trust no proxy, don't leave `TRUSTED_PROXIES` blank: set it to `127.0.0.1`, which no request from outside the container comes from.

A value the API can't use stops it starting, and `docker compose logs api` says what's wrong with it. A `PORT` that isn't a port is refused sooner, by Compose itself.

For any other change to [`compose.yml`](../compose.yml), write a `compose.override.yml` beside it, holding only what's different. [Compose reads both](https://docs.docker.com/compose/how-tos/multiple-compose-files/merge/), and Git ignores yours, so it never gets in the way of an upgrade.

## HTTPS

`compose.yml` lets only the computer it's on reach the API, which speaks plain HTTP. For anyone else, put a proxy in front of it that has your domain's certificate. Use the one you have, as with [nginx](#nginx-on-the-same-computer), or if there's none, run [Caddy](#caddy-in-a-container), which gets a certificate by itself.

Whichever it is, the proxy must:

- **Say whom each request came from.** The API [limits what each address may ask for](api-conventions.md#limits), and takes the address from `X-Forwarded-For`. The proxy must set that header itself, or add the caller's address to its end.
- **Wait 2 minutes for an answer.** A count can wait its turn for longer than the 60 seconds that nginx allows by default.

Both examples use `api.example.org`, so put your own domain in its place.

### nginx, on the same computer

<!-- Certbot's folder and files. -->
<!-- cspell:ignore letsencrypt fullchain privkey -->

```nginx
server {
    listen 443 ssl;
    server_name api.example.org;

    ssl_certificate /etc/letsencrypt/live/api.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.example.org/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 120s;
    }
}
```

The certificate's paths are [Certbot](https://certbot.eff.org/)'s. Change the port in `proxy_pass` if you changed `PORT`.

### Caddy, in a container

Ports 80 and 443 must be free, and open to the internet. Point the domain at the server's IPv4 address, with no `AAAA` record: Docker doesn't tell Caddy the address of anyone who comes by IPv6, so all of them would share one address's limits.

Write this as `compose.override.yml`, then run `docker compose up --detach --wait`:

```yaml
services:
    caddy:
        image: caddy:2-alpine
        command: caddy reverse-proxy --from api.example.org --to api:3000
        restart: unless-stopped
        ports:
            - 80:80
            - 443:443
        networks:
            - api
        volumes:
            - caddy:/data

volumes:
    caddy:
```

Change the port after `api:` if you changed `PORT`. The volume keeps the certificate, so don't delete it: the authorities that issue certificates limit how many you may ask for.

### Checking it

From another computer, on another network, open `https://api.example.org/v1/methods`. Then find that request in the log:

```sh
docker compose logs api
```

Its `remoteAddress` must be that computer's public address. If it's the proxy's, everyone who uses your API shares one address's limits, and gets a 429 once they reach them together. Check that the proxy sends `X-Forwarded-For`, and that `TRUSTED_PROXIES` holds the proxy's address.

### A CDN in front

Every request then comes to your proxy from the CDN, so its addresses go in `TRUSTED_PROXIES` too. Most CDNs publish them. Keep the range that's there:

```sh
TRUSTED_PROXIES=10.213.77.0/24,198.51.100.0/24
```

That's enough for nginx. Caddy replaces the CDN's `X-Forwarded-For` unless it's told to believe the CDN too, by its [`trusted_proxies`](https://caddyserver.com/docs/caddyfile/options#trusted-proxies) option. That takes a Caddyfile in place of the `command` above.

### A proxy on another computer

The API must then be reachable from that computer, so publish its port on an address they share, such as a private network's, in `compose.override.yml`:

```yaml
services:
    api:
        ports: !override
            - 192.0.2.10:3000:3000
```

Set `TRUSTED_PROXIES` to the proxy's address alone. Keep everyone else from reaching the port, since it isn't encrypted. Docker's ports pass by most firewalls on the same computer, `ufw` included, so a firewall has to be in front of it.

## Logs

`docker compose logs api` shows them, with `--follow` to keep watching. Each line is a JSON object. A request gets one as it arrives and one when it's answered, with another between them if it's refused. `/health` gets one only when something goes wrong.

A request's line holds its caller's IP address, which privacy laws can cover, but never the ballots it sent. Docker keeps the last 50 MB, then drops the oldest.

The log belongs to the container, so it goes when the container is replaced: by an upgrade, a rollback or a changed setting. To keep it, save it first:

```sh
docker compose logs --no-log-prefix api > ~/polled-answer.log
```

## Choosing a version

Each version of the API that's released has a tag, such as `@polledanswer/api@0.2.0`, which is the first this guide works with. [Its changelog](../packages/api/CHANGELOG.md) lists what each one changed, and [versioning](versioning.md) says what its number promises. To run one:

```sh
git fetch --tags
git checkout "@polledanswer/api@0.2.0"
docker compose up --detach --build --wait
```

## Upgrading

1. Read the changelog from your version to the new one. Before 1.0.0, any of them can change what the API accepts and answers.
2. Get the new version, which doesn't start it yet. On `main`, that's `git pull`. For a version that was released:

    ```sh
    git fetch --tags
    git checkout "@polledanswer/api@0.3.0"
    ```

3. Compare your `.env` with `.env.example`, for any new setting.
4. Build it on the newest Node 26, fetch the newest version of anything in your `compose.override.yml`, such as Caddy, then start it all:

    ```sh
    docker compose build --pull
    docker compose pull --ignore-buildable
    docker compose up --detach --wait
    ```

The API is away for a few seconds, while the old container [stops](#stopping) and the new one starts. Upgrade at least as often as [Node releases security fixes](https://nodejs.org/en/blog/vulnerability), even with no new version of the API: step 4 alone does it.

## Rolling back

Check out the version you had, and start it:

```sh
git checkout "@polledanswer/api@0.2.0"
docker compose up --detach --build --wait
```

There's no data to lose, since the API stores none. It forgets how much each address has used of its limits, as it does whenever it restarts.

## Stopping

```sh
docker compose stop
```

The API takes no new requests and finishes the ones it has, which can take 10 seconds. A count that's still waiting for its turn gets a 503. `docker compose up --detach --wait` starts it again, and `docker compose down` removes its container and network too.
