class_name Runners
extends RefCounted
## Every playable runner: look, stats (1–5), price and unlock level.
## Add a runner by adding an entry here; the shop, lobby and model pick it up.

const RARITY_NAMES := ["Common", "Rare", "Epic", "Legendary"]
const RARITY_COLORS := [Color("9a93a8"), Color("57d8ff"), Color("b07bff"), Color("f5c542")]
const STATS := [["speed", "Speed"], ["stealth", "Stealth"], ["carry", "Carry"]]
const MAX_STAT := 5
const DEFAULT := "goldie"

const LIST := [
	{
		"id": "goldie", "name": "Goldie", "rarity": 0,
		"price": 0, "currency": "coins", "level": 1,
		"desc": "Always shining. Always running. Everyone starts somewhere.",
		"speed": 3, "stealth": 3, "carry": 3,
		"body": Color("f5c542"), "accent": Color("5a3f1c"), "visor": Color("101018"),
		"metallic": 0.55, "scale": 1.0, "accessory": "none",
	},
	{
		"id": "shade", "name": "Shade", "rarity": 1,
		"price": 1500, "currency": "coins", "level": 1,
		"desc": "Moves through the dark without a sound. Guards never hear a thing.",
		"speed": 3, "stealth": 5, "carry": 2,
		"body": Color("2e2b40"), "accent": Color("7b61ff"), "visor": Color("b9a8ff"),
		"metallic": 0.3, "scale": 0.97, "accessory": "hood",
	},
	{
		"id": "dash", "name": "Dash", "rarity": 1,
		"price": 2500, "currency": "coins", "level": 2,
		"desc": "First in, first out. Nobody has ever caught Dash on camera.",
		"speed": 5, "stealth": 2, "carry": 2,
		"body": Color("e8493a"), "accent": Color("f4efe3"), "visor": Color("101018"),
		"metallic": 0.25, "scale": 0.95, "accessory": "cap",
	},
	{
		"id": "brick", "name": "Brick", "rarity": 2,
		"price": 4000, "currency": "coins", "level": 3,
		"desc": "Slow, loud, and carries half the vault in one trip.",
		"speed": 2, "stealth": 1, "carry": 5,
		"body": Color("6b7a8f"), "accent": Color("ffb347"), "visor": Color("ffb347"),
		"metallic": 0.6, "scale": 1.18, "accessory": "helmet",
	},
	{
		"id": "volt", "name": "Volt", "rarity": 2,
		"price": 80, "currency": "gems", "level": 1,
		"desc": "Too fast for the cameras and too bright to miss.",
		"speed": 5, "stealth": 3, "carry": 3,
		"body": Color("57d8ff"), "accent": Color("1b1826"), "visor": Color("ffe08a"),
		"metallic": 0.45, "scale": 1.0, "accessory": "antenna",
	},
	{
		"id": "regent", "name": "Regent", "rarity": 3,
		"price": 250, "currency": "gems", "level": 10,
		"desc": "The legend every vault fears. Only the best runners ever meet Regent.",
		"speed": 4, "stealth": 4, "carry": 5,
		"body": Color("fff1c2"), "accent": Color("f5c542"), "visor": Color("1b1826"),
		"metallic": 0.9, "scale": 1.05, "accessory": "crown",
	},
]


static func get_runner(id: String) -> Dictionary:
	for r in LIST:
		if r.id == id:
			return r
	return LIST[0]


static func exists(id: String) -> bool:
	for r in LIST:
		if r.id == id:
			return true
	return false
