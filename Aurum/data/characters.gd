class_name Characters
extends RefCounted
## Realistic base people for the character creator, and the shared animations.
## 3D people: Renderpeople free models (CC BY 4.0), see assets/characters/CREDITS.md.

const DIR := "res://assets/characters/renderpeople/"

const BASES := [
	{"id": "eric", "gender": "male", "label": "Look 1"},
	{"id": "nathan", "gender": "male", "label": "Look 2"},
	{"id": "carla", "gender": "female", "label": "Look 1"},
	{"id": "claudia", "gender": "female", "label": "Look 2"},
	{"id": "sophia", "gender": "female", "label": "Look 3"},
]

## Animation name -> the model file it comes from. All six files share one
## skeleton. "manuel" is used only for its dance: its texture shows a grey
## patch on the head, so it is not offered as a look.
const ANIMATIONS := {
	"idle": "sophia",
	"walk": "nathan",
	"dance": "manuel",
}

const MIN_HEIGHT := 0.92
const MAX_HEIGHT := 1.08

const DEFAULT := {"gender": "male", "base": "eric", "height": 1.0}


static func path(base_id: String) -> String:
	return DIR + base_id + ".glb"


static func bases_for(gender: String) -> Array:
	return BASES.filter(func(b: Dictionary) -> bool: return b.gender == gender)


static func get_base(id: String) -> Dictionary:
	for b in BASES:
		if b.id == id:
			return b
	return BASES[0]


## Cleans up a saved or received appearance so it is always valid.
static func sanitize(look: Dictionary) -> Dictionary:
	var base := get_base(str(look.get("base", DEFAULT.base)))
	return {
		"gender": base.gender,
		"base": base.id,
		"height": clampf(float(look.get("height", 1.0)), MIN_HEIGHT, MAX_HEIGHT),
	}


## Every file the given looks need, for preloading behind the loading screen.
static func files_for(looks: Array) -> Array[String]:
	var out: Array[String] = []
	for f in ANIMATIONS.values():
		out.append(path(f))
	for look in looks:
		var p := path(str(look.get("base", DEFAULT.base)))
		if not out.has(p):
			out.append(p)
	return out


static func all_files() -> Array[String]:
	return files_for(BASES)
