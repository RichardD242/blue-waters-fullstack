# fjord ranger search server (searxng)

fjord ranger shows search results in its own design. the results come from a
[searxng](https://docs.searxng.org/) server, a free metasearch engine you run yourself.
it answers in json, so there's no scraping and nothing to get blocked.

## start it

you need [docker](https://docs.docker.com/get-docker/).

1. **replace `secret_key` first.** open `settings.yml` and put your own random secret into
   `server.secret_key`. make one with:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   (or `openssl rand -hex 32`). don't commit your real secret.

2. start the server (from this folder):

   ```bash
   docker compose up -d
   ```

it runs on `http://localhost:8888`, only reachable from this computer, and starts again
by itself after a reboot. stop it with `docker compose down`.

## check that it works

```bash
curl "http://localhost:8888/search?q=test&format=json"
```

you should get json with a `results` list. then in fjord ranger: settings → search →
results source **SearXNG**, address `http://localhost:8888`, press **test**.

## on a small server instead

you can run the same `docker-compose.yml` on any small linux server (a vps or a raspberry pi):

- change the port line to `"8888:8080"` so it's reachable from outside, and put it behind
  https (e.g. caddy or nginx) if it's on the internet
- set `SEARXNG_BASE_URL` to the server's real address
- if other people can reach it, turn `server.limiter` back on in `settings.yml`

then point fjord ranger at it: settings → search → server address, e.g. `https://search.example.com`.
