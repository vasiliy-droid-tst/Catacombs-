# Catacombs

A first-person crawl through torch-lit catacombs. Put the restless dead back to rest with a crossbow,
where **where you hit matters**: every skeleton tracks damage per body part.

Runs in the browser on PC and phone, with no install needed. Built with [Babylon.js](https://www.babylonjs.com/) (Apache 2.0).
All textures and sounds are generated in code, so the game ships no image or audio files.

## Hit zones

| Zone | Damage | What happens when it breaks |
| --- | --- | --- |
| Head | ×2.5 | Skull pops off: dead in one bolt |
| Torso | ×1 | Collapses into a heap of bones |
| Arm (each) | ×0.6 | Arm falls off: slower attacks; with no arms it can only bite |
| Leg (each) | ×0.6 | Leg falls off: it crawls after you |

Each hit comes off that part's own health and the skeleton's total health (100), so enough limb hits also finish it.
The panel in the top-left shows the last skeleton you hit, part by part. Press **H** to see the invisible hitboxes.

## Controls

| | PC | Phone |
| --- | --- | --- |
| Move | W A S D | Left thumb (push far to run) |
| Run | Shift | |
| Look | Mouse | Drag on the right |
| Shoot | Left click | FIRE (drag it to aim) |
| Map on / off | Tab or M | MAP button |
| Show hit zones | H | Pause menu |
| Pause | Esc | ❚❚ button |

## Co-op (2 to 4 players)

1. Everyone opens the game and types a name.
2. One player taps **Host a game** and reads out the 4-letter room code.
3. The others type the code and tap **Join**.
4. The host taps **Start together**; guests tap **Enter the catacombs**.

Works over the internet or on the same Wi-Fi. Phones and PCs can play together.

- Skeletons are shared; each player has their own health. No friendly fire.
- If you go down, a partner standing next to you for 2.5 seconds revives you at half health.
  You lose only when everyone is down.
- Partners appear as hooded figures carrying a torch (it really lights the tunnels), with a name tag and an arrow on the map.
- The host's game runs the skeletons and damage, so the host should keep the game open in front.
  In co-op, pausing does not stop the game.

Connections use WebRTC through [PeerJS](https://peerjs.com/) (MIT): its free public server only
introduces the players, then the game data goes directly between devices (or through PeerJS's relay
when a home router blocks direct connections).

## Map

A see-through map over the view, centred on you, in the style of classic action-RPG overlay maps.
It only shows tunnels you have seen. Orange dots are torches, red dots are skeletons you can see right now
(bright red when awake), and dashed blue lines are ledges you can drop from but not climb.
In the pause menu, **Map turns with you** keeps your facing pointing up.

## Run it

Any static web server works. From this folder:

```bash
npx http-server -c-1 -p 8080 .
```

Then open http://localhost:8080. Or turn on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root).
On a phone, use the browser's **Add to Home screen** to install it like an app.

## Code layout

```
index.html, style.css  page, HUD and menus
js/main.js       scene, player, crossbow, HUD, game loop
js/map.js        the level grid (one character per 3 m cell), heights, pathfinding, line of sight
js/physics.js    grid collision for the player and skeletons (no Babylon: can run on a co-op host)
js/zones.js      hit-zone damage rules (no Babylon)
js/skeleton.js   skeleton model, hitboxes, AI, animation, falling bones
js/level.js      builds walls, niches, ribs, decor and torches from the grid
js/textures.js   procedural stone, bone, flame and cobweb textures
js/audio.js      synthesised sound with a stone-hall reverb
vendor/babylon.js  the parts of Babylon.js the game uses, bundled into one file
tests/zones-test.js  `npm test`: damage rules, map connectivity, collision
```

To rebuild `vendor/peerjs.js`: `npx esbuild tools/peerjs-entry.js --bundle --format=esm --minify --outfile=vendor/peerjs.js`.
To test co-op without the internet, run a local PeerJS server and add `?peer=127.0.0.1:9000` to the address.

To rebuild `vendor/babylon.js` (only needed when using more of Babylon): `npm install`, then `npm run vendor`.
When you change any file, bump `VERSION` in `sw.js` so installed copies update.
