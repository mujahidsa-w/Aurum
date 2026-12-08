# Animations

Motion captures taken from these models and baked onto our people's skeleton
by `tools/bake_animations.gd` (only the movement is used, no meshes or textures).
Both are licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from Sketchfab.

| Files | From | Author |
|---|---|---|
| pistol_idle, pistol_walk, pistol_run, pistol_back, pistol_left, pistol_right | [Allyce - Tomb Explorer (Tomb Survivors)](https://sketchfab.com/3d-models/allyce-tomb-explorer-tomb-survivors-eb0d9a77208d4b06ac8f27a641c36d9f) | aspilizinhosolol |
| run, down | [Roblox Mixamo Animations Pack](https://sketchfab.com/3d-models/roblox-mixamo-animations-pack-2fc20a1bdccd4489becb0347d039a4dd) | sixteysevenharry |

To bake again, put the two source files in `tools/_anim_src/` as `allyce.glb`
and `roblox.glb` (that folder is not committed) and run
`godot --headless --path . res://tools/bake_animations.tscn`.
