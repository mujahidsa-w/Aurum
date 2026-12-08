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
| `scenes/lobby` | Main lobby: profile, coins and gems, game modes, equipped runner in 3D, daily reward, settings |
| `scenes/runners` | Runner roster: browse, see stats, buy with coins or gems, equip |
| `data/runners.gd` | Every runner: look, stats, price, unlock level. Add new runners here |
| `scenes/run` | Placeholder for the gameplay |
| `ui/components` | Reusable pieces: background, currency icons, 3D character stage, settings window |
| `tests/` | Automated checks |

Physics uses Godot's built-in **Jolt Physics**.

## Accounts
Accounts are stored **on the device only** for now (passwords are salted and hashed).
Online accounts need a backend; only `autoload/account.gd` will change when it is added.

## Tests
```
godot --headless --path . res://tests/flow_test.tscn
```
Plays through boot, login, lobby, the game and back, sign-out and guest mode. Prints `ALL TESTS PASSED`.

Screenshots of every screen (needs a display):
```
godot --path . res://tests/screenshots.tscn -- <output folder>
```

## Exporting
Presets for Windows, Android and iOS are in `export_presets.cfg`.
Before the first release, set the real package / bundle ID (now `com.aurum.game`),
the Android keystore and the Apple team ID in **Project → Export**.
