<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="assets/banner-m-dark.svg"><source media="(max-width: 600px)" srcset="assets/banner-m-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg">
  <img src="assets/banner-light.svg" alt="DS Network — Minecraft server status and whitelist. Java + Bedrock, Velocity, Fabric" width="100%">
</picture>

<p align="center">
  <picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="assets/motd-m-dark.svg"><source media="(max-width: 600px)" srcset="assets/motd-m-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/motd-dark.svg"><img src="assets/motd-light.svg" alt="A small Minecraft network. Whitelisted: ask on the site to get in." width="100%"></picture>
</p>

<p align="center">
  <a href="https://join.errornoslash.be"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/link-join-dark.svg"><img src="assets/link-join-light.svg" alt="join" height="40"></picture></a>
  <a href="https://mc-api.errornoslash.be/admin/"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/link-admin-dark.svg"><img src="assets/link-admin-light.svg" alt="admin" height="40"></picture></a>
  <a href="https://github.com/ErrorNoSlash/mc-site/actions/workflows/plugin.yml"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/link-plugin-dark.svg"><img src="assets/link-plugin-light.svg" alt="plugin" height="40"></picture></a>
  <a href="https://mc-api.errornoslash.be/api/status"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/link-status-dark.svg"><img src="assets/link-status-light.svg" alt="status.json" height="40"></picture></a>
</p>

<p align="center">
  <picture>
    <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="assets/terminal-m-dark.svg"><source media="(max-width: 600px)" srcset="assets/terminal-m-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/terminal-dark.svg">
    <img src="assets/terminal-light.svg" alt="A terminal running /list, /ping --all, /whitelist add, ls ~/mc-site and /msg dias" width="100%">
  </picture>
</p>

---

## 📌 Pages

<p align="center">
  <a href="https://join.errornoslash.be"><picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="assets/page-join-m-dark.svg"><source media="(max-width: 600px)" srcset="assets/page-join-m-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/page-join-dark.svg"><img src="assets/page-join-light.svg" alt="join.errornoslash.be — the status, and the form to ask to join" width="50%"></picture></a><a href="https://mc-api.errornoslash.be/admin/"><picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="assets/page-admin-m-dark.svg"><source media="(max-width: 600px)" srcset="assets/page-admin-m-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/page-admin-dark.svg"><img src="assets/page-admin-light.svg" alt="the admin page — approve, deny, switch the whitelist on" width="50%"></picture></a><br><a href="api/"><picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="assets/page-api-m-dark.svg"><source media="(max-width: 600px)" srcset="assets/page-api-m-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/page-api-dark.svg"><img src="assets/page-api-light.svg" alt="mc-api.errornoslash.be — server pings, requests, ntfy pushes" width="50%"></picture></a><a href="velocity-plugin/"><picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="assets/page-plugin-m-dark.svg"><source media="(max-width: 600px)" srcset="assets/page-plugin-m-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/page-plugin-dark.svg"><img src="assets/page-plugin-light.svg" alt="the Velocity plugin — checks every login at the proxy" width="50%"></picture></a>
</p>

## 🧱 How it works

<p align="center">
  <a href="https://join.errornoslash.be"><picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="assets/how-it-works-m-dark.svg"><source media="(max-width: 600px)" srcset="assets/how-it-works-m-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/how-it-works-dark.svg"><img src="assets/how-it-works-light.svg" alt="how-it-works.md — the site on GitHub Pages, a Node API next to the servers, a Velocity plugin that checks every login, and ntfy pushes to approve or deny" width="100%"></picture></a>
</p>

## 📝 server.properties

<p align="center">
  <picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="assets/server-properties-m-dark.svg"><source media="(max-width: 600px)" srcset="assets/server-properties-m-light.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/server-properties-dark.svg"><img src="assets/server-properties-light.svg" alt="server.properties — address mc.errornoslash.be, Bedrock on port 19132, servers survival, survival-old and anarchy, whitelist: ask at join.errornoslash.be" width="100%"></picture>
</p>

<details>
<summary>🛠️ Set it up</summary>

<br>

**1. Folders on the server.** The API and the itzg images all run as uid 1000:

```bash
sudo mkdir -p /data/minecraft/whitelist/export /data/minecraft/velocity/plugins/ds-whitelist /data/minecraft/archived
sudo chown -R 1000:1000 /data/minecraft/whitelist /data/minecraft/velocity/plugins/ds-whitelist
sudo chown $USER: /data/minecraft/archived   # mc-backup --archive writes the list of archived worlds here
```

**2. The plugin.** Download it from **Actions → Build plugin → the latest green run → Artifacts → ds-whitelist**, and copy the jar into Velocity's plugins folder. It needs Velocity 4 on Java 25, which `itzg/mc-proxy:java25` has.

```bash
rm -f /data/minecraft/velocity/plugins/ds-whitelist-*.jar   # an older version, if there is one
cp ds-whitelist-VERSION.jar /data/minecraft/velocity/plugins/
gh attestation verify ds-whitelist-VERSION.jar -R ErrorNoSlash/mc-site   # optional: proves it was built here
```

**3. The API.** Clone this repo next to your Minecraft `docker-compose.yml` as `mc-site/`, and copy the `whitelist-api` service, Velocity's extra mounts and the `mc-api` network from [`server/docker-compose.yml`](server/docker-compose.yml). The API gets a small network of its own with only Nginx Proxy Manager and Ntfy on it:

```bash
docker network create mc-api        # then add mc-api (external) to NPM and Ntfy in your main compose file
```

Secrets live in the sops-encrypted `secrets.yaml` of the NixOS config, like `VELOCITY_SECRET`; the stack is started with `sops exec-env` (the `mc-up` alias). Add the admin token without it ever showing on screen:

```bash
sops set ~/nixos-config/secrets.yaml '["WHITELIST_ADMIN_TOKEN"]' "\"$(head -c 32 /dev/urandom | sha256sum | cut -d' ' -f1)\""
mc-up
env -C ~/Docker/stacks/minecraft sops exec-env ~/nixos-config/secrets.yaml 'docker compose restart velocity'
docker logs Velocity 2>&1 | grep -i whitelist   # → "Whitelist loaded: 0 players, NOT enforced"
```

**4. HTTPS.** In Nginx Proxy Manager, add a Proxy Host from `mc-api.errornoslash.be` to `http://Whitelist-API:8080`, with a Let's Encrypt certificate and **Force SSL** on.

**5. ntfy.**

```bash
docker exec -it Ntfy ntfy user add mc-whitelist
docker exec -it Ntfy ntfy access mc-whitelist mc-whitelist write-only
docker exec -it Ntfy ntfy token add mc-whitelist                     # tk_…  → NTFY_TOKEN in secrets.yaml
docker exec -it Ntfy ntfy access YOUR_USER mc-whitelist read-only    # so your phone may subscribe
```

Subscribe to `mc-whitelist` in the ntfy app, then press **test** on the admin page. If it fails, the admin page says why: `ENOTFOUND` means Ntfy isn't on the `mc-api` network, and `401/403` means the token or its access is wrong.

**6. Turn it on.** Open [`mc-api.errornoslash.be/admin/`](https://mc-api.errornoslash.be/admin/) (home network or Tailscale only: anywhere else it doesn't exist), paste the token (`sops -d --extract '["WHITELIST_ADMIN_TOKEN"]' ~/nixos-config/secrets.yaml`), add yourself, let the regulars join once, press **add all**, then switch **OFF** to **ON**.

**Deploy.** The site is served with GitHub Pages: **Settings → Pages → Source: GitHub Actions**, custom domain `join.errornoslash.be`, plus a DNS `CNAME` record (DNS only) pointing `join` at `errornoslash.github.io`. Every push to `site/` deploys it; [`assets/languages.py`](assets/languages.py) first makes the Dutch pages (`/`, the English ones go to `/en/`), then [`assets/pack.py`](assets/pack.py) turns the scripts and styles of every page into one small file each.

</details>

<details>
<summary>🏅 Ranks, tab list and chat</summary>

<br>

Five ranks, the same on every world: **Owner**, **Admin**, **Mod**, **Regular** (20 hours played, given by [`server/playtime.fish`](server/playtime.fish)) and **Member** (everyone). [LuckPerms](https://luckperms.net) keeps them in one small database (`mc-luckperms-db`), so a rank given anywhere counts everywhere. They show in three places:

| where           | made by                                                        | set in                                       |
| --------------- | -------------------------------------------------------------- | -------------------------------------------- |
| **tab list**    | [Velocitab](https://modrinth.com/plugin/velocitab) on the proxy: the whole network in one list, sorted by rank, with the header and footer | `server/config/velocitab/tab_groups.yml`     |
| **above heads** | Velocitab (the badge in front of the name)                     | the same file, `nametag`                    |
| **chat**        | [Styled Chat](https://modrinth.com/mod/styled-chat) on every world | `server/config/worlds/styled-chat.json`     |

Commands like EssentialsX (which only runs on Paper) come from [Essential Commands](https://modrinth.com/mod/essential-commands): `/home`, `/tpa`, `/spawn`, `/back`, `/warp`, `/rtp` and more, per rank (see the top of `server/ranks.fish`; its settings are in `server/config/worlds/EssentialCommands.properties`).

The files in `server/config/` are copied over the servers' own copies on every start, so edit them here, push, pull on the server and run `mc-up`.

The first time, two database passwords go into sops without showing on screen, then the ranks are made once:

```fish
for name in LUCKPERMS_DB_PASSWORD LUCKPERMS_DB_ROOT_PASSWORD
    sops set ~/nixos-config/secrets.yaml "[\"$name\"]" "\"$(head -c 32 /dev/urandom | sha256sum | cut -d' ' -f1)\""
end
mc-up
fish ~/Docker/stacks/minecraft/mc-site/server/ranks.fish            # makes the ranks
fish ~/Docker/stacks/minecraft/mc-site/server/ranks.fish NAME owner # gives a rank (after NAME joined once)
```

A rank later on: `ranks.fish NAME admin` (or `mod`, `regular`, `member`). Survival has Polymer, which Velocitab warns can clash with its sorting and the badges above heads; if players there get kicked or the list looks wrong, set `send_scoreboard_packets: false` in `server/config/velocitab/config.yml` (the list, header and chat badges stay).

</details>

<details>
<summary>⚙️ Customize</summary>

<br>

| to change         | edit                                                                |
| ----------------- | ------------------------------------------------------------------- |
| the addresses     | `site/scripts/shared/config.js` (API, Java and Bedrock addresses)          |
| a text            | the page or script (English) and the same line in `assets/words.txt`, with its Dutch version on the line below it |
| the splash texts  | the `splashes` list in `site/scripts/shared/config.js`                     |
| the books on the shelf | `bookColors` in `site/scripts/home/bookshelf.js`, the size at `.shelf` in `site/styles/style.css` |
| the preloader     | the constants at the top of `site/scripts/shared/preloader.js`; back from the world map or with the back button it plays again, quicker (`500` in `firstPaint.js`) |
| the page transition | the times at the top of `site/scripts/shared/blockFlip.js`; it covers every page until the meadow is drawn, at most `drawLimit`; the blocks are drawn in `firstPaint.js` |
| the meadow        | the constants at the top of `site/scripts/meadow/meadowScene.js`           |
| grass and trees   | `meadowColors` and `treeLeaves` in `site/scripts/meadow/meadowWorld.js`; the bushes on the leaves are `bushTurns` and `bushDepth`, after [Better Leaves](https://modrinth.com/resourcepack/better-leaves), how near the bark gets ridges is `barkDepth` |
| the title screen  | `site/styles/home.css`                                               |
| colours and lines | the CSS variables at the top of `site/styles/style.css`             |
| the servers shown | `STATUS_SERVERS` in the compose file                                |
| the ranks' look   | `server/config/velocitab/tab_groups.yml` and `server/config/worlds/styled-chat.json` |
| who may do what   | `server/ranks.fish`, then run it again                              |
| the kick message  | the admin page (MiniMessage; `{name}` and `{site}` are filled in)   |
| the share image   | `python3 assets/og.py` takes it again from the meadow (needs Playwright) → `site/images/og-image.png` |
| the tab icon      | `site/images/favicon.svg`, `site/favicon.ico` and `site/images/apple-touch-icon.png` |

</details>

<details>
<summary>🔐 Security</summary>

<br>

| piece          | how                                                                                   |
| -------------- | ------------------------------------------------------------------------------------- |
| **workflows**  | every action pinned to a full commit SHA, no permissions by default, Dependabot weekly and a week behind new releases; the API tests run without network or rights |
| **plugin jar** | built in GitHub Actions with a signed build-provenance attestation                    |
| **container**  | Node 26 LTS, unprivileged user, read-only filesystem, no Linux capabilities, a `noexec` `/tmp`, ¼ core, 256 MB and 64 processes at most; Node's own permission lock on top: it can't start programs or read outside its folders |
| **game servers** | on their own network, which the server's firewall keeps out of the home network and Tailscale (`minecraft-lan` in the NixOS config); 1024 processes at most each |
| **if the API were taken over** | it writes only its own folder; the plugin's `seen.tsv` and the archived list are mounted read-only, the worlds and the proxy's folder not at all; its network reaches only NPM, Ntfy and the game servers, and only answers NPM and Ntfy (`LISTEN_HOST`); its ntfy token can only post to `mc-whitelist` |
| **plugin**     | treats the API's `whitelist.txt` as untrusted: size limits, every line checked, and when it's gone or broken the last good one keeps counting (`whitelist-last.txt`), so a lost file never opens the server; the kick message can only use colours and text styles (no clicks, links or hovers), the player's name can't add tags |
| **admin**      | the page itself is served by the API and only exists on the home network and Tailscale (a 404 anywhere else); its calls are same-origin only, the public site can't make them; logging in takes the token **and** a 6-digit code from an authenticator app (`server/admin-2fa.fish`), a code works once, also after a restart; the token alone opens nothing while 2FA is on; the token is swapped for an HttpOnly session cookie, never stored; a login ends after 30 min unused (7 days with remember) and after 12 h at most (30 days); every login and lockout is pushed to ntfy; 10 wrong tries lock an address out for 15 min, 30 from anywhere lock everyone out; the page shows the login before yours and can log out every device |
| **map**        | for whitelisted players only, 5 logins each; its scripts can only talk to `/map/`, so something bad in BlueMap or a world can't use an admin's login |
| **skins**      | the API fetches them (Mojang for Java, Geyser for Bedrock), so visitors never contact another server; the public site only gets those of who is online now; every picture is checked and kept for an hour |
| **other servers and files** | Mojang's and the game servers' answers, `seen.tsv` and the map logins are untrusted: size and time limits, every value checked |
| **floods**     | limits per address (IPv6 per /64), half-sent requests closed after 15 s, a cap on connections and on Mojang lookups |
| **site**       | https only, a strict Content-Security-Policy, API answers drawn as text (never HTML), the pages hide themselves inside someone else's frame |
| **requests**   | Java names checked with Mojang, 3 an hour per address, a hidden field for bots; the blacklist reads like any declined request |
| **whitelist**  | Java by UUID, Bedrock by Floodgate name (Java names can't contain the dot)            |
| **ntfy buttons** | signed links that expire after 7 days; one press uses up the whole notification      |

</details>

<details>
<summary>📚 API and settings</summary>

<br>

| method   | path                                        | who              |
| -------- | ------------------------------------------- | ---------------- |
| `GET`    | `/api/status`                               | anyone           |
| `GET`    | `/api/skins/:name` (who is online now)      | public           |
| `POST`   | `/api/requests` `{edition, name, note}` (note required: who is asking) | anyone |
| `GET`    | `/api/requests/lookup?edition=&name=`       | anyone           |
| `POST`   | `/api/act/:id/approve\|deny?exp=&sig=`      | signed ntfy link |
| `GET`    | `/admin/`                                   | the admin page, home network / Tailscale only (404 elsewhere) |
| `GET`    | `/api/admin/login`                          | whether a code is asked for |
| `POST`   | `/api/admin/login` `{token, code, remember}` | token + code → cookie |
| `POST`   | `/api/admin/logout`                         | session          |
| `POST`   | `/api/admin/logout-everywhere`              | session          |
| `GET`    | `/api/admin/overview` (`?auto=1` doesn't count as use) | session |
| `GET`    | `/api/admin/skins/:uuid`                    | session          |
| `POST`   | `/api/admin/requests/:id/approve\|deny`     | session          |
| `DELETE` | `/api/admin/requests/:id`                   | session          |
| `POST`   | `/api/admin/players` `{edition, name}`      | session          |
| `DELETE` | `/api/admin/players/:key`                   | session          |
| `POST`   | `/api/admin/blocked` (a request, a player, or by name) | session |
| `DELETE` | `/api/admin/blocked/:key`                   | session          |
| `DELETE` | `/api/admin/seen/:uuid` (off the seen list until they come back) | session |
| `PUT`    | `/api/admin/settings` `{enforced, message}` | session          |
| `POST`   | `/api/admin/test-notification`              | session          |

| variable                    | default                     | meaning                                          |
| --------------------------- | --------------------------- | ------------------------------------------------ |
| `ADMIN_TOKEN`               | required                    | the admin password; also signs the ntfy buttons  |
| `ADMIN_TOTP_SECRET`         |                             | the second login step (`server/admin-2fa.fish` makes one) |
| `SITE_URL`                  | required                    | the site, for CORS, the kick message and ntfy    |
| `ALLOWED_ORIGINS`           | required                    | origins allowed to call the API                  |
| `PUBLIC_API_URL`            |                             | the API's https address, for the ntfy buttons and the admin page |
| `LISTEN_HOST`               | every network               | only answer on the network with this alias        |
| `CLIENT_IP_HEADER`          |                             | the header holding the visitor's address         |
| `ADMIN_NETWORKS`            | anywhere                    | networks the admin works from, `10.0.0.0/24, …`  |
| `SESSION_HOURS`             | `12`                        | how long a login lasts at most                   |
| `REMEMBER_DAYS`             | `30`                        | the same with "remember on this device"          |
| `IDLE_MINUTES`              | `30`                        | a login ends after this long unused              |
| `REMEMBER_IDLE_DAYS`        | `7`                         | the same with "remember on this device"          |
| `DATA_DIR`                  | `/data`                     | the API's own files (read-write)                 |
| `EXPORT_DIR`                | `PLUGIN_DIR`                | where `whitelist.txt` for the plugin goes        |
| `SEEN_FILE`                 | `PLUGIN_DIR/seen.tsv`       | who joined, written by the plugin (read-only)    |
| `ARCHIVED_FILE`             | `/archived/archived.txt`    | the archived worlds, written by `mc-backup` (read-only) |
| `OFF_FILE`                  | `off.txt` next to it        | servers turned off on purpose, written by `mc-off` (read-only) |
| `STATUS_SERVERS`            | `DS Network=velocity:25565` | `name=host:port, …`; the first is the proxy      |
| `SLEEPING_WORLDS`           |                             | worlds that stop while nobody plays, shown with three z's, and joining wakes them |
| `MAP_UPSTREAM`              | `http://mc-survival:8100`   | where BlueMap answers                            |
| `MAP_DAYS`                  | `30`                        | how long a login on the map lasts                |
| `STATUS_CACHE_SECONDS`      | `15`                        | how often the servers are pinged at most         |
| `STATUS_SHOW_PLAYERS`       | `true`                      | show online player names                         |
| `FLOODGATE_PREFIX`          | `.`                         | must match Floodgate's `username-prefix`         |
| `FLOODGATE_REPLACE_SPACES`  | `true`                      | must match Floodgate's `replace-spaces`          |
| `MAX_PENDING`               | `100`                       | stop taking requests above this many waiting     |
| `NTFY_URL`                  | `https://ntfy.sh`           | your ntfy; here `http://Ntfy`                    |
| `NTFY_TOPIC` / `NTFY_TOKEN` |                             | the topic and access token                       |
| `NTFY_PRIORITY`             | `3`                         | 1 to 5; compose sets `4` so requests buzz        |

Data lives in `/data/minecraft/whitelist/` (`requests.json`, `whitelist.json`, `logins.json`, and `export/whitelist.txt` for the plugin). `mc-backup` ([`server/backup.fish`](server/backup.fish)) backs it up with the worlds: `mc-backup` for everything, `mc-backup survival anarchy` for some, `--list`, `--keep N`, `--to DIR`, `--restore NAME`. A world you no longer play: `mc-backup --archive NAME` packs it away for good (kept in `<backups>/archive`, never thinned out), stops its server and can free its space; `--unarchive NAME` brings it back, then `mc-up`. Nothing else changes: the script lists the world in `/data/minecraft/archived/archived.txt` (the proxy drops it from its server list within seconds, the status and the site show it under archived worlds with its date and size) and sets `MC_<NAME>=0` in the stack's `.env`, so `mc-up` leaves it off. A new world needs `deploy: replicas: ${MC_<NAME>:-1}` in its service, like the others.

A server you only want off for a while: `mc-off anarchy back in december` ([`server/power.fish`](server/power.fish)) stops it, keeps `mc-up` from starting it, and the site shows it as **OFF** with that reason and the date, instead of **DOWN** (which stays for a server that should be up but isn't answering). `mc-on anarchy`, then `mc-up`, turns it back on; `mc-off` alone lists what is off. Nothing happens to the world.

**Sleeping worlds.** A world nobody plays in for 15 minutes is saved and stops, which gives its memory back; the first player who picks it wakes it, in about a minute. [AutoStopper](https://github.com/Criseda/AutoStopper) does that on the proxy. Its list and the time are in [`server/config/autostopper/config.yml`](server/config/autostopper/config.yml), the same worlds are in `x-sleeping-worlds` and the two `allow` lines of `autostopper-docker` in the compose file. `/autostopper status` shows how they are, `/autostopper hold NAME` keeps one awake. The world map sleeps along with survival. A world that's off or archived is commented out in that list: take the `#` off after `mc-on` or `--unarchive`, then `docker restart Velocity`. Who joins while their world sleeps waits in the lobby until it's up (plugin 1.8.1 or newer).

**Admin page.** The overview starts with what needs you: each waiting request (with whether the account is real, which listed players its note names, and whether they joined before) and each player who isn't listed, as one card with the safe button first. Under it the players, as a table with where each one is right now, filtered by online, Java, Bedrock or the blacklist; `/` jumps to the search. On the right the worlds, with who is in each (the lobby too), and the latest history. The full history and the kick message have pages of their own. The worlds come from the same pings as the public page, so vanished staff don't show as online there.

**Blacklist.** On the admin page, **block** (on a request, a player who joined, or in a player's popup) declines them, takes them off the whitelist and turns them away from then on, whitelist on or off; online, they're kicked. The **blacklist** filter above the player table shows who is on it (with your reason, which only you see) and takes them off again. A blacklisted player can't send a request; checking their request just shows "declined".

**Turned away.** When someone who isn't on the whitelist tries to join, ntfy tells you once, with **Add**, **Block** and **Delete** (at most 10 an hour, so a wave of strangers can't bury your phone). They also show under "seen, not listed" on the admin page, with the same three buttons. **Delete** takes them off that list until they try again, and that next try notifies you again; without it, you hear about each player only the first time. What was announced and deleted is kept in the API's `seen-alerts.json`.

**Worlds.** `/worlds` (or `/menu`) shows every world with who plays there and whether it's up, and takes you to the one you pick; `/lobby` (or `/hub`) goes back to the lobby. Bedrock players get it as a menu with a button per world, Java players as a list in chat drawn like the tab list, a click on a world taking them there. Both open by themselves when a player lands in the lobby and stays there a few seconds (SmartRejoin sends returning players on first), so nobody has to type `/server survival`. It's in the Velocity plugin ([`WorldPicker`](velocity-plugin/src/main/java/be/errornoslash/dswhitelist/WorldPicker.java)); a new world shows up in it by itself, with grass for an icon until it gets its own block in `ICONS`.

**Guide.** `/guide` (or `/cheatsheet`) explains the commands and mods in chat, with extra topics only staff see. The text is in [`Guide`](velocity-plugin/src/main/java/be/errornoslash/dswhitelist/Guide.java).

**Map.** `/map` in game opens [BlueMap](https://bluemap.bluecolored.de/) of survival, for players only: a link to click, or a code to type at `mc-api.errornoslash.be/map/` (Bedrock). Both work once, for 10 minutes; the browser then stays logged in for 30 days, as long as the player stays whitelisted. BlueMap's own web server (port 8100) is never published: the API checks the login and passes the request through ([`map.js`](api/src/map.js)). The mod is `bluemap-5.30-fabric.jar` in survival's `mods/`; set `accept-download: true` in `config/bluemap/core.conf` once. Vanished staff don't show on it.

**Maintenance.** `mc-maintenance` ([`server/maintenance.fish`](server/maintenance.fish)): `in 30 Back at 22:00` or `at 21:30 …` warns everyone in the worlds (at 60, 30, 15, 10, 5 and 1 minutes) and then closes the network, `cancel` drops it, `on` closes it now, `off` opens it again, `say` sends a message. While closed, **MAINTENANCE** takes the place of the versions in the server list, anyone joining gets your message, and only the owner gets in. It needs plugin 1.7.1 or newer.

**Staff tools.** `/vanish` hides you on the whole network: no join or leave line, not in the tab list, `/list`, the tab header's count, the server list or the world picker's counts, and mobs ignore you. Staff (mod and up) still see you. The worlds' Vanish mod does the hiding inside a world; the Velocity plugin ([`Vanish`](velocity-plugin/src/main/java/be/errornoslash/dswhitelist/Vanish.java)) catches `/vanish` first, hides you from everything the proxy shows (the tab list through Velocitab), and saves it in LuckPerms as `vanish_on_join`, which every world reads when you join it, so switching worlds or reconnecting keeps you hidden from the first moment. It works in the lobby too. `/vanish on NAME` and `off NAME` (admins) work for a player in your world or the lobby. `/invsee NAME` and `/endersee NAME` open a player's inventory or ender chest, also while they're offline (the worlds' InvView mod, as `/view inv` and `/view echest`): mods can look, admins can also take items out, and nobody opens an owner's. The permissions are in [`server/ranks.fish`](server/ranks.fish).

**Updates.** `mc-update` ([`server/update.fish`](server/update.fish)) checks every pinned mod, plugin, Geyser, Floodgate, Velocity and the Fabric loader for a newer version, and the jars put in a world's `mods` folder by hand (VeinMiner, Fabric API: found by their checksum on Modrinth), and lists what it would take and what it won't. It won't take a version that conflicts: one that doesn't support the worlds' Minecraft version, needs something that isn't installed or can't run next to something that is, a ViaVersion without the same ViaBackwards, a less stable version than the one pinned (a release stays on releases), or a new major Velocity. After you say yes, it backs up the running worlds, writes the new versions into the stack's compose file, starts the stack and waits for every changed world and the proxy (with the whitelist) to come up. A newer jar in a `mods` folder replaces the old one (kept in the world's `mods.before-update`) and that world restarts. If one doesn't come up, it puts the old versions back by itself, jars included. `mc-update --check` only looks, `--yes` doesn't ask, `--skip velocitab,geyser` leaves those where they are. At the end it prints the `sed` that makes the same change in this repo's copy. The images are left to Dependabot.

**Logs.** `mc-logs` ([`server/logs.fish`](server/logs.fish)) shows the last lines of the proxy, the API and every server; `mc-logs survival` follows one live (or `proxy`, `api`), `mc-logs -f` follows them all at once, `-g word` keeps only lines with that word, `-n 500` goes further back.

</details>

<details>
<summary>📁 Structure</summary>

<br>

```
.
├── site/                 # GitHub Pages: the pages, styles, fonts and images
│   └── scripts/
│       ├── shared/       # on every page or also on the admin page: covers, popups, buttons, skins, helpers
│       ├── home/         # the main page: worlds on the shelf, the open book, requests, the QR code
│       └── meadow/       # the background: meadow.js talks to a worker, meadowScene.js draws in it
├── admin/                # the admin page, served by the API itself (only to ADMIN_NETWORKS)
├── api/                  # the whitelist API (Node 26, no dependencies) + Dockerfile
├── velocity-plugin/      # the DS Whitelist plugin (Velocity 4, Java 25)
├── server/               # your Minecraft compose with the API added, its scripts (ranks.fish, ...) and config/ (tab list, chat, commands)
├── assets/               # this README's SVGs (build.py, its inputs in src/), words.txt with every text in English and Dutch, languages.py and pack.py for the deploy
└── .github/              # deploy + plugin workflows, Dependabot
```

</details>

<details>
<summary>🛠️ How this README works</summary>

<br>

No widgets, no third-party cards. Like the profile README, the banner and the terminal are hand-written SVGs, animated with SMIL and a little CSS, in a dark and a light version that follow your system theme. They also come in a narrow version for phones. The site's pixel fonts (Monocraft and Pixelify Sans) are embedded in each one, and the block world under the marquee is made for it.

| piece        | what moves                                                                       |
| ------------ | -------------------------------------------------------------------------------- |
| **banner**   | the DS blocks pop in and flicker, the prompt types in-game commands, the title glitches, the marquee scrolls over the block world |
| **terminal** | types five commands and prints their output, then starts over                    |
| **the rest** | the motd, the page cards, `how-it-works.md`, `server.properties` and the buttons rise in once, the cursors blink |

They're generated by [`assets/build.py`](assets/build.py): change `COMMANDS`, `SESSION`, `MARQUEE`, `MOTD`, `PAGES` or `FOOTER` and run `python3 assets/build.py`.

Fonts: [Minecraft Font](https://github.com/IdreesInc/Minecraft-Font) on the site, [Monocraft](https://github.com/IdreesInc/Monocraft) by Idrees Hassan and [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans), both SIL Open Font License 1.1 (licences in `assets/src/` and `site/fonts/`). Skins come from Mojang, and for Bedrock from [Geyser's API](https://geysermc.org). Not an official Minecraft product; not approved by or associated with Mojang or Microsoft.

</details>

---

<p align="center">
  <a href="https://contact.errornoslash.be"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/footer-copy-dark.svg"><img src="assets/footer-copy-light.svg" alt="©Dias Stas" height="44"></picture></a>
  <a href="https://hello.errornoslash.be"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/footer-website-dark.svg"><img src="assets/footer-website-light.svg" alt="website" height="44"></picture></a>
  <a href="https://blog.errornoslash.be"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/footer-blog-dark.svg"><img src="assets/footer-blog-light.svg" alt="blog" height="44"></picture></a>
  <a href="https://contact.errornoslash.be"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/footer-contact-dark.svg"><img src="assets/footer-contact-light.svg" alt="contact" height="44"></picture></a>
  <a href="https://gitlab.com/ErrorN0Slash"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/footer-gitlab-dark.svg"><img src="assets/footer-gitlab-light.svg" alt="gitlab" height="44"></picture></a>
  <a href="https://mastodon.social/@slashy" rel="me"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/footer-mastodon-dark.svg"><img src="assets/footer-mastodon-light.svg" alt="mastodon" height="44"></picture></a>
</p>
