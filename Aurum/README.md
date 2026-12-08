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

## Credits
3D people by [Renderpeople](https://renderpeople.com), free models, licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Full list in
`assets/characters/CREDITS.md`.
