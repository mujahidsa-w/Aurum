# Aurum

Godot 4.7 game for PC (Windows), Android and iPhone.

## Open the project
1. Install [Godot 4.7](https://godotengine.org/download).
2. In Godot, choose **Import** and pick `Aurum/project.godot`.
3. Press **F5** to run.

## What is here
| Folder | What it does |
|---|---|
| `autoload/` | Always-on systems: `UiTheme` (look and feel), `Settings`, `Account` (sign-in and profile), `SceneLoader` (loading screen and fades) |
| `scenes/boot` | Logo splash |
| `scenes/loading` | Loading screen with progress and tips |
| `scenes/login` | Sign in, create account, play as guest |
| `scenes/creator` | Character creator: man or woman, choose a look, set the height, preview idle, walk and dance |
| `scenes/lobby` | Main lobby: profile, coins, game modes, your character in 3D, daily reward, settings |
| `data/characters.gd` | The realistic base people and which file each animation comes from |
| `ui/components/human_model.gd` | Loads a person and plays the shared animations on them (all models share one skeleton) |
| `scenes/city` | The open city: players, third-person camera, HUD and pause menu |
| `world/city_builder.gd` | Builds the city: streets, buildings with lit windows, the bank, plaza, police station, hideout, park |
| `data/city_layout.gd` | The city plan (same seed on every device) and where players spawn |
| `autoload/net.gd` | Online play: host, join, dedicated server, player list and movement sync |
| `autoload/game.gd` | Cops and robbers, decided by the server: sides, vault, gold, arrests, jail, rewards |
| `data/heist.gd` | The heist rules and places, shared by server and players |
| `data/server_accounts.gd` | The players a server knows: sign-in check, saved city cash and record, top players |
| `autoload/social.gd` | Chat and clans, run and saved by the server |
| `ui/components/chat_box.gd`, `clan_dialog.gd` | The chat in the city and the clans window |
| `data/vehicles.gd` | Car kinds, where each car is parked, who may drive what |
| `scenes/city/city_car.gd` | A drivable car: arcade physics, kerbs, turning wheels, police lights |
| `data/weapons.gd` | Guns, armour and health: each gun's numbers, who may shoot whom, going down, healing |
| `data/shop.gd`, `ui/components/shop_dialog.gd` | The gun store: what it sells, prices, the counter, the buy window |
| `scenes/city/aim_pose.gd` | Body movement on top of the animations: places the gun first (rifle butt in the shoulder, pistol in front), then reaches both hands to its grips and closes the fingers; aiming up and down, running lean, money bag |
| `tools/bake_animations.gd` | Moves motion captures from other skeletons onto ours (saved in `assets/animations/`) |
| `scenes/city/shot_fx.gd`, `ui/components/combat_hud.gd` | Muzzle flash, tracer and gunshot sound; crosshair, health, ammo and hit marks |
| `scenes/city/props.gd`, `world/grass_field.gd` | Model props (gold bars, cash, bags, benches, bins, hydrants, trees) and wind-blown grass |
| `ui/components` | Reusable pieces: background, currency icons, 3D character stage, settings, play window, touch controls |
| `tests/` | Automated checks |

Physics uses Godot's built-in **Jolt Physics**.

## Playing online
Press **PLAY** in the lobby:
- **Host a city**: you play and run the server. Friends on the same Wi-Fi join with the address shown at the top left of the city.
- **Join**: type the host's or server's address (add `:port` for another port,
  e.g. `game.example.com:31337`). The address is remembered.
- **Practice alone**: no network.

Dedicated server (a PC or cloud machine, no player of its own), port 24680 by default (UDP):
```
godot --headless --path . -- --server --port 24680
```
Players send their own movement 20 times a second; the server checks it (no
impossible speeds) and sends everyone's positions back. A city holds up to
**8 players**.

## Online server (free)
Every change builds a ready server and puts it on the repository's
[aurum-latest release](https://github.com/mujahidsa-w/Aurum/releases/tag/aurum-latest)
(see `.github/workflows/aurum-builds.yml`). Two free ways to run it:

**A. A free cloud machine (always on).** Oracle Cloud's *Always Free* tier
(a card is asked for to check who you are; Always Free machines are not charged):
1. Create an instance: image **Ubuntu**, shape **VM.Standard.A1.Flex** (ARM, 1 OCPU
   and 6 GB are plenty) or **VM.Standard.E2.1.Micro**. Keep the SSH key it offers.
2. Open the game port: the instance's subnet → **Security List** → *Add Ingress
   Rule*: source `0.0.0.0/0`, protocol **UDP**, destination port **24680**.
3. Connect with SSH and run:
   ```
   curl -fsSL https://raw.githubusercontent.com/mujahidsa-w/Aurum/claude/confident-ptolemy-jjush8/Aurum/server/install.sh | sudo bash
   ```
   It installs the server as a service (starts with the machine, restarts if it
   stops), opens UDP 24680 in the machine's firewall and prints the address to
   type in the game. Run the same line again to update. Logs: `journalctl -u aurum -f`.

**B. Your own PC with a free tunnel (on while the PC is on).** Unzip
`Aurum-windows.zip` and start the server with
`Aurum.exe --headless -- --server`; then make a free UDP tunnel to local port
24680 with [playit.gg](https://playit.gg) and give friends the address it shows
(`name.playit.gg:12345`, port included).

Players and clans are saved by the server (`server_accounts.json`, `clans.json`).

## iPhone
`Aurum-unsigned.ipa` on the release page is the iPhone app without a signature.
Install it from a PC or Mac with [Sideloadly](https://sideloadly.io) (or AltStore):
plug in the iPhone, drop the `.ipa` in, sign in with any Apple ID. With a free
Apple ID the app works for 7 days, then install it again (your progress stays).
On the iPhone: Settings → General → VPN & Device Management → trust your Apple ID,
and turn on Settings → Privacy & Security → Developer Mode.

On phones the game uses touch controls: drag on the left half to walk (push far
to run), drag on the right half to look; buttons for Jump (Brake in a car), Dance,
Gun (again to switch guns), Fire (hold for the AK), Reload, Action (vault, gold,
arrests, cars, the gun store), Chat and Menu. Buttons keep clear of the notch.

## Cops and robbers
Entering the city you choose a side (change it from the menu when you are not wanted).
- **Robbers** start at the hideout. Hold **E** at the bank's vault door to crack it (8 s):
  the alarm rings and you are **wanted**. Inside the open vault, hold E to grab gold
  bags (up to 4, each one slows you down). Carry them to the glowing circle at the
  hideout and hold E to stash them: city cash plus lobby coins and XP.
- **Police** start at the station. Get next to a wanted robber and hold E to arrest:
  the robber loses the gold and spends 20 s in the jail next to the station.
- The vault holds 12 bags and refills 90 s after it is emptied.
The server decides everything (who can do what, where, and when); players only ask.

## Cars
19 cars are parked around the city: 3 police cruisers at the station (cops only),
2 getaway cars outside the hideout, and civilian cars (sedans, hatchbacks, taxis)
along the streets. Walk up to one and press **E** to drive; press E again to get out.
W/S accelerate, brake and reverse, A/D steer, **Space** is the handbrake (on phones
the left stick drives and the Action button gets out). Cars roll over kerbs but
not up the bank's steps, and slide along walls.
- Do every heist action on foot; drive to get away (or to give chase).
- A cop can only arrest a driver whose car has (nearly) stopped: block them in.
- The driver's device moves the car and sends it to the server, which refuses
  impossible speeds (over 130 km/h) and passes it to everyone else.

Controls: WASD or a gamepad stick to move, Shift to run, Space to jump, G to dance,
E (hold) for actions, E to get in or out of a car, Q gun, click fire, right-click aim,
R reload, mouse to look, Esc for the menu. On phones: drag on the left half to move (push
far to run), drag on the right half to look, plus Jump, Dance, Gun, Fire and a held Action button.

## Guns
Everyone carries a pistol. Press **Q** to draw it (press again to switch to the next gun
you own, and once more to put it away), **click** to fire at the middle of the screen,
hold **right-click** to aim closer, **R** to reload. On phones: the Gun button, then Fire.

| Gun | Price | Damage | Magazine | Fire | Range |
|---|---|---|---|---|---|
| Pistol | everyone has one | 25 | 12 | one shot per click | 70 m |
| AK-47 | $15,000 | 20 | 30 | automatic (hold) | 110 m |

**Gun store.** Everything is bought with city cash at the gun store (the block next to the
park, orange GUN STORE sign). Stand in the green ring at the counter and press **E**
(Action on phones). It sells the AK-47 and body armour ($4,000, 50 points that take
damage before health). Guns you buy are yours for good and saved by the server; armour
is used up by hits. The lobby's Shop button shows the catalogue. Cops earn $2,500 for
each arrest, plus $1,000 per money bag the robber was carrying.
- Cops may shoot robbers the police are after (wanted, or carrying gold); robbers may
  shoot cops. No shooting your own side, people in cars, or people already down.
- Each pistol hit takes 25 of 100 health (armour first). Health comes back on its own after 8 seconds
  without being hit.
- At 0 a player goes **down** and can't move: a downed cop is back at the station
  10 s later; a downed robber gets up after 15 s with 40 health, unless a cop
  arrests them first.
- The server decides every hit: it checks the fire rate, ammo, where the shot came
  from, the rules above, and that no wall was in the way.

With the gun out, people move with real motion captures: a two-handed stance standing,
walking forward, backward and sideways, and running with the gun low. The gun is
placed first and the hands are then reached to it, so nothing passes through the fingers:
the right hand closes round the grip with the trigger finger on the trigger, the left
hand wraps the pistol or holds the AK's handguard, and the AK's butt rests in the shoulder;
the upper body bends up or down to where you aim. Without it there is a real run, and a
player who goes down falls onto their back. Everyone has an athletic build (thicker
arms, shoulders, chest and neck). Robbers carry a money bag on their back while they hold gold. The vault holds real
gold bars, there is cash on the bank counter and at the hideout, the pavements
have benches, bins and fire hydrants, the streets and park are lined with real linden
trees whose leaves stir in the wind, and the park is full of grass that moves in the
wind (thicker on higher graphics quality).

## Chat and clans
Press **T** or **Enter** to talk (the **Chat** button on phones). Everyone in the city
reads it, and it shows over your head for others; start a line with **/c** to talk
only to your clan. The server cleans every line and stops anyone talking too fast.

**Menu → Clan**: make a clan (a name and a 2–4 letter tag) or join one. Members
show the tag before their name. Gold a member stashes also counts for the clan,
and the window ranks the city's clans by it. The leader can remove members; if
the leader leaves, the longest-standing member takes over.
The server keeps the clans in `user://clans.json` (a dedicated server can use
another file with `--clans <file>`), so they survive a restart. Members are known
by their name, which the server protects (see below). Guests can't make or join clans.

## Signing in to a server
Every server keeps its own list of players (`user://server_accounts.json`, or
`--accounts <file>` for a dedicated server):
- The first time a signed-in player joins, the server keeps their **online key**,
  a hash made from their name and password. The password never leaves the device,
  and the same name and password give the same key on any phone or PC.
- After that, the server sends a random challenge and the player answers with a
  hash of key + challenge, so the key is not sent again. A wrong password is
  turned away, and so is a guest trying to use a player's name or anyone using
  a name already in the city.
- The server keeps each player's city cash and record (gold stashed, robberies,
  arrests). **Menu → Clans and top players → Top players** ranks them.

Two limits for now: the first visit sends the key in plain text (fine on your own
Wi-Fi; an encrypted connection comes with the hosted server), and each server has
its own players, so a shared account server is the next step.

## Accounts
The lobby account (coins, XP, look) is stored **on the device** (passwords are salted
and hashed); game servers check who you are as described above.
Online accounts need a backend; only `autoload/account.gd` will change when it is added.

## Tests
```
godot --headless --path . res://tests/flow_test.tscn
```
Plays through boot, login, the character creator, lobby, walking in the city and back, sign-out and guest mode. Prints `ALL TESTS PASSED`.

Online test, with a real dedicated server and a bot started as separate programs:
```
godot --headless --path . res://tests/net_test.tscn
```

Screenshots of every screen (needs a display):
```
godot --path . res://tests/screenshots.tscn -- <output folder>
```
Add `--city` after the folder for only the city shots, `--cars` for only the cars, `--social` for chat and clans, or `--guns` for guns, gold, money, props and grass.

## Exporting
Presets for Windows, Android, iOS and the Linux servers (x86_64 and ARM) are in
`export_presets.cfg`; `.github/workflows/aurum-builds.yml` exports them on every
change. The iOS preset exports an Xcode project only (with a placeholder team ID),
which the workflow builds on a Mac runner without signing.
Before the first release, set the real package / bundle ID (now `com.aurum.game`),
the Android keystore and the Apple team ID in **Project → Export**.

## Credits
3D people by [Renderpeople](https://renderpeople.com), free models, licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Full list in
`assets/characters/CREDITS.md`.

Cars by Daniel Zhabotinsky (Sketchfab), free low-poly models, licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Full list in
`assets/vehicles/CREDITS.md`.

The pistol, AK-47, gold bars, cash, money bag, bench, bin, fire hydrant and trees are free models by
Sketchfab artists, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Authors in `assets/weapons/CREDITS.md` and `assets/props/CREDITS.md`.

The gun-holding, running and falling animations are motion captures by aspilizinhosolol and
sixteysevenharry (Sketchfab), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
baked onto our skeleton. Details in `assets/animations/CREDITS.md`.
