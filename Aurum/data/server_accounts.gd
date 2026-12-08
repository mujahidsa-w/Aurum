class_name ServerAccounts
extends RefCounted
## The players a game server knows, kept in a file on the server.
##
## The first time a signed-in player joins, the server keeps their online key
## (see Account.make_online_key). After that the player must prove they have
## the same key, without sending it again: the server sends a random
## challenge and the player answers with a hash of key + challenge. So nobody
## else can play under their name on this server, and their city cash and
## record are kept here between visits.

const STATS := ["cash", "stashed", "heists", "arrests"]

var path: String = "user://server_accounts.json"
## lower-case name -> {"name", "key", "cash", "stashed", "heists", "arrests", "guns", "created", "seen"}
## ("guns": the guns bought at the gun store, besides the pistol)
var players: Dictionary = {}


func load_file(from: String = "") -> void:
	if from != "":
		path = from
	players = {}
	if not FileAccess.file_exists(path):
		return
	var data = JSON.parse_string(FileAccess.get_file_as_string(path))
	if not data is Dictionary:
		return
	for k in data:
		var d = data[k]
		if not d is Dictionary or str(d.get("key", "")).length() != 64:
			continue
		var rec := {"name": str(d.get("name", k)), "key": str(d.key),
				"created": str(d.get("created", "")), "seen": str(d.get("seen", ""))}
		for s in STATS:
			rec[s] = int(d.get(s, 0))
		rec.guns = _clean_guns(d.get("guns", []))
		players[str(k)] = rec


func save() -> void:
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(players, "\t"))
		f.close()


func has(player_name: String) -> bool:
	return players.has(player_name.to_lower())


func get_record(player_name: String) -> Dictionary:
	return players.get(player_name.to_lower(), {})


static func valid_key(key: String) -> bool:
	if key.length() != 64:
		return false
	for ch in key:
		if not ((ch >= "0" and ch <= "9") or (ch >= "a" and ch <= "f")):
			return false
	return true


## First visit: remember this player's key.
func create(player_name: String, key: String) -> Dictionary:
	var now := Time.get_datetime_string_from_system(true)
	var rec := {"name": player_name, "key": key, "created": now, "seen": now}
	for s in STATS:
		rec[s] = 0
	rec.guns = []
	players[player_name.to_lower()] = rec
	save()
	return rec


## Fresh random challenge for a proof.
static func challenge() -> String:
	return Crypto.new().generate_random_bytes(16).hex_encode()


## What the player answers to a challenge.
static func proof(key: String, nonce: String) -> String:
	return (key + ":" + nonce).sha256_text()


func check_proof(player_name: String, nonce: String, answer: String) -> bool:
	var rec := get_record(player_name)
	return not rec.is_empty() and proof(rec.key, nonce) == answer


func touch(player_name: String) -> void:
	var rec := get_record(player_name)
	if not rec.is_empty():
		rec.seen = Time.get_datetime_string_from_system(true)
		save()


func set_cash(player_name: String, cash: int) -> void:
	var rec := get_record(player_name)
	if not rec.is_empty():
		rec.cash = cash
		save()


## Keep a player's cash and bought guns (one write).
func set_belongings(player_name: String, cash: int, guns: Array) -> void:
	var rec := get_record(player_name)
	if not rec.is_empty():
		rec.cash = cash
		rec.guns = _clean_guns(guns)
		save()


static func _clean_guns(list: Variant) -> Array:
	var out := []
	if list is Array:
		for k in Weapons.GUN_ORDER:
			if k != "pistol" and (list as Array).has(k):
				out.append(k)
	return out


func add_stat(player_name: String, stat: String, amount: int) -> void:
	var rec := get_record(player_name)
	if not rec.is_empty() and STATS.has(stat):
		rec[stat] = int(rec[stat]) + amount
		save()


## The best players by gold stashed: [{"name", "stashed", "heists", "arrests"}].
func top(count: int = 10) -> Array:
	var list := players.values().filter(func(r) -> bool: return int(r.stashed) > 0 or int(r.arrests) > 0)
	list.sort_custom(func(a, b) -> bool:
		return int(a.stashed) > int(b.stashed) if int(a.stashed) != int(b.stashed) else int(a.arrests) > int(b.arrests))
	return list.slice(0, count).map(func(r) -> Dictionary:
		return {"name": r.name, "stashed": r.stashed, "heists": r.heists, "arrests": r.arrests})
