# Deploying Pixel Poker (play online with friends)

The whole game ships as **one Go binary** with the frontend embedded, and it
talks to clients over WebSocket on the same port. There are two ways to put it
online. Pick one.

---

## Option A — Render (easiest, free, public HTTPS URL)

No DuckDNS or router setup needed. Render builds the `Dockerfile` for you and
gives you a `https://pixel-poker-xxxx.onrender.com` URL you can share.

1. Push this repo to GitHub (already done if you're reading this there).
2. Go to https://render.com → **New → Blueprint** → connect this repo.
   Render reads `render.yaml` and deploys automatically.
3. Share the resulting URL. WebSockets (`wss://`) work out of the box.

Note: the **free** plan sleeps after ~15 min idle and takes ~50s to wake on the
next visit. Fine for casual games; upgrade to a paid plan for always-on.

(Fly.io / Railway work the same way using the `Dockerfile`.)

---

## Option B — Self-host + DuckDNS (your own machine, your domain)

Use this if you want it at `https://<yoursub>.duckdns.org`. DuckDNS maps a name
to **your machine's public IP**, so the machine must be reachable from the
internet (port-forwarded).

1. **Run the server** on the host machine:
   ```sh
   ./scripts/build-and-run.sh        # builds + runs on :8080
   ```
2. **Point DuckDNS at this machine.** Get your token at https://www.duckdns.org,
   then keep the record updated:
   ```sh
   DUCKDNS_DOMAIN=yoursub DUCKDNS_TOKEN=your-token ./scripts/duckdns-update.sh
   ```
3. **Forward a port on your router** to the host machine's LAN IP, port `8080`
   (e.g. external `8080` → `192.168.x.x:8080`).
4. Friends play at `http://<yoursub>.duckdns.org:8080`.

   For plain DuckDNS there's no HTTPS, so the page is served over `http://` and
   the game automatically uses `ws://` — that's fine. (For `https://`/`wss://`
   you'd put a reverse proxy like Caddy in front with a real certificate, which
   DuckDNS supports via DNS-01, but that's optional.)

The host machine must stay on and awake while people are playing.

---

## Local build (no hosting)

```sh
./scripts/build-and-run.sh
# open http://localhost:8080
```
