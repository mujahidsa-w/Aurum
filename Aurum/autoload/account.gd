extends Node
## Player account and profile.
##
## For now accounts live only on this device (user://account.cfg), with
## salted password hashes. An online backend (and Game Center / Google Play
## sign-in) will replace the storage part later; the scenes only use the
## public functions below, so they will not need to change.

signal profile_changed

const PATH := "user://account.cfg"
const MIN_NAME := 3
const MAX_NAME := 16
const MIN_PASSWORD := 6
const START_COINS := 500
const START_GEMS := 20
const DAILY_REWARD := 100

var logged_in: bool = false
var is_guest: bool = false
var display_name: String = ""
var level: int = 1
var xp: int = 0
var coins: int = 0
var gems: int = 0
var last_daily: String = ""
var selected_mode: String = "city"
## Appearance for the 3D character: {"gender", "base", "height"}. Empty until
## the player finishes the character creator. Small on purpose: it is what
## gets sent to other players online.
var character: Dictionary = {}
## Proves who we are to game servers (see Net). Made from the name and
## password, so it is the same on every device, and the password itself never
## leaves this one. Empty for guests.
var online_key: String = ""

var _key: String = ""  # lower-case user name, or "guest"
var _cfg := ConfigFile.new()
var _path: String = PATH


func _ready() -> void:
	reload()


## Re-reads the save file. `path` lets automated tests use their own file.
func reload(path: String = PATH) -> void:
	_path = path
	_cfg = ConfigFile.new()
	_cfg.load(_path)
	logged_in = false
	is_guest = false
	_key = ""
	var session := str(_cfg.get_value("session", "user", ""))
	if session != "" and _cfg.has_section_key("users", session):
		_load_profile(session)


# --- Sign-in -----------------------------------------------------------------

## Returns "" on success, otherwise a message to show the player.
func register(user_name: String, password: String, confirm: String, remember: bool = true) -> String:
	user_name = user_name.strip_edges()
	var err := validate_name(user_name)
	if err != "":
		return err
	var key := user_name.to_lower()
	if key == "guest" or _cfg.has_section_key("users", key):
		return "That name is already taken."
	if password.length() < MIN_PASSWORD:
		return "Password must be at least %d characters." % MIN_PASSWORD
	if password != confirm:
		return "Passwords do not match."
	var salt := Crypto.new().generate_random_bytes(16).hex_encode()
	var profile := _new_profile(user_name, salt, _hash(salt, password))
	profile["online_key"] = make_online_key(user_name, password)
	_cfg.set_value("users", key, profile)
	_start_session(key, remember)
	return ""


## Returns "" on success, otherwise a message to show the player.
func sign_in(user_name: String, password: String, remember: bool = true) -> String:
	var key := user_name.strip_edges().to_lower()
	if key == "" or password == "":
		return "Enter your name and password."
	if key == "guest" or not _cfg.has_section_key("users", key):
		return "Wrong name or password."
	var data: Dictionary = _cfg.get_value("users", key)
	if _hash(str(data.get("salt", "")), password) != str(data.get("hash", "")):
		return "Wrong name or password."
	data["online_key"] = make_online_key(str(data.get("name", key)), password)
	_cfg.set_value("users", key, data)
	_start_session(key, remember)
	return ""


func play_as_guest() -> void:
	if not _cfg.has_section_key("users", "guest"):
		var n := "Guest%04d" % (randi() % 10000)
		_cfg.set_value("users", "guest", _new_profile(n, "", ""))
	_start_session("guest", true)


func sign_out() -> void:
	_save_profile()
	logged_in = false
	is_guest = false
	online_key = ""
	_key = ""
	_cfg.set_value("session", "user", "")
	_cfg.save(_path)
	profile_changed.emit()


static func validate_name(user_name: String) -> String:
	if user_name.length() < MIN_NAME or user_name.length() > MAX_NAME:
		return "Name must be %d–%d characters." % [MIN_NAME, MAX_NAME]
	for i in user_name.length():
		var c := user_name.unicode_at(i)
		var ok := (c >= 48 and c <= 57) or (c >= 65 and c <= 90) or (c >= 97 and c <= 122) \
				or c == 95 or c > 127
		if not ok:
			return "Use letters, numbers and _ only."
	return ""


# --- Progress ----------------------------------------------------------------

func xp_to_next_level() -> int:
	return 100 + (level - 1) * 50


func add_xp(amount: int) -> void:
	xp += amount
	while xp >= xp_to_next_level():
		xp -= xp_to_next_level()
		level += 1
	_changed()


func add_coins(amount: int) -> void:
	coins = maxi(0, coins + amount)
	_changed()


func can_claim_daily() -> bool:
	return last_daily != Time.get_date_string_from_system()


func claim_daily() -> bool:
	if not can_claim_daily():
		return false
	last_daily = Time.get_date_string_from_system()
	coins += DAILY_REWARD
	_changed()
	return true


func select_mode(mode_id: String) -> void:
	selected_mode = mode_id
	_changed()


# --- Character -------------------------------------------------------------

func has_character() -> bool:
	return not character.is_empty()


func save_character(look: Dictionary) -> void:
	character = Characters.sanitize(look)
	_changed()


# --- Storage -----------------------------------------------------------------

func _new_profile(user_name: String, salt: String, pw_hash: String) -> Dictionary:
	return {
		"name": user_name, "salt": salt, "hash": pw_hash,
		"level": 1, "xp": 0, "coins": START_COINS, "gems": START_GEMS,
		"last_daily": "", "mode": "city",
		"character": {},
	}


func _start_session(key: String, remember: bool) -> void:
	_load_profile(key)
	_cfg.set_value("session", "user", key if remember else "")
	_cfg.save(_path)
	profile_changed.emit()


func _load_profile(key: String) -> void:
	var d: Dictionary = _cfg.get_value("users", key)
	_key = key
	logged_in = true
	is_guest = key == "guest"
	display_name = str(d.get("name", key))
	level = int(d.get("level", 1))
	xp = int(d.get("xp", 0))
	coins = int(d.get("coins", 0))
	gems = int(d.get("gems", 0))
	last_daily = str(d.get("last_daily", ""))
	selected_mode = str(d.get("mode", "city"))
	online_key = str(d.get("online_key", ""))
	if online_key == "" and not is_guest:
		# Signed in before online keys existed: make one; signing in again
		# with the password replaces it with the one other devices use.
		online_key = Crypto.new().generate_random_bytes(32).hex_encode()
		d["online_key"] = online_key
		_cfg.set_value("users", key, d)
	var saved: Dictionary = d.get("character", {})
	character = Characters.sanitize(saved) if not saved.is_empty() else {}


func _save_profile() -> void:
	if _key == "" or not _cfg.has_section_key("users", _key):
		return
	var d: Dictionary = _cfg.get_value("users", _key)
	d["level"] = level
	d["xp"] = xp
	d["coins"] = coins
	d["gems"] = gems
	d["last_daily"] = last_daily
	d["mode"] = selected_mode
	d["character"] = character.duplicate()
	_cfg.set_value("users", _key, d)
	_cfg.save(_path)


func _changed() -> void:
	_save_profile()
	profile_changed.emit()


static func make_online_key(user_name: String, password: String) -> String:
	return ("aurum-online:%s:%s" % [user_name.to_lower(), password]).sha256_text()


static func _hash(salt: String, password: String) -> String:
	return (salt + ":" + password).sha256_text()
