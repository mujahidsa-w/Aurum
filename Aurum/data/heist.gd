class_name Heist
## Rules of cops and robbers. Shared by the server (which decides) and every
## player (which shows what they can do), so both always agree.
##
## Robbers crack the Aurum Bank vault (this sets off the alarm and makes them
## wanted), grab gold bags, and carry them to the hideout to cash in. Cops
## arrest wanted robbers, who lose their gold and sit in jail for a while.

const ROLES := ["robber", "cop"]

const GOLD_MAX := 12            ## bags in a full vault
const MAX_BAGS := 4             ## a robber can carry this many
const BAG_VALUE := 5000         ## city cash per bag delivered
const SLOW_PER_BAG := 0.08      ## each bag makes you this much slower

const CRACK_TIME := 8.0
const GRAB_TIME := 2.5
const DELIVER_TIME := 1.0
const ARREST_TIME := 1.2
const ARREST_RANGE := 2.4
const JAIL_TIME := 20.0
const VAULT_RESTOCK := 90.0

## Lobby rewards (coins and XP of the player's account).
const COINS_PER_BAG := 40
const XP_PER_BAG := 30
const COINS_PER_ARREST := 30
## City cash a cop gets for an arrest (to spend at the gun store).
const ARREST_CASH := 2500
const ARREST_CASH_PER_BAG := 1000
const XP_PER_ARREST := 25

enum Vault { CLOSED, CRACKING, OPEN, EMPTY }

const ACTION_TIME := {
	"crack": CRACK_TIME, "grab": GRAB_TIME, "deliver": DELIVER_TIME, "arrest": ARREST_TIME,
}
const ACTION_TEXT := {
	"crack": "Crack the vault", "grab": "Grab a gold bag",
	"deliver": "Stash the gold", "arrest": "Arrest",
}


# --- Places ------------------------------------------------------------------

static func bank_center() -> Vector3:
	return CityLayout.block_center(CityLayout.BANK)


## Top of the bank's stone base: the floor inside.
static func bank_floor() -> float:
	return CityLayout.CURB + 1.05


## The vault door, in the wall between the hall and the vault room.
static func vault_door() -> Vector3:
	return bank_center() + Vector3(-8.3, bank_floor(), 0)


static func at_vault_door(pos: Vector3) -> bool:
	var d := vault_door() + Vector3(1.6, 0, 0)
	return _flat(pos, d) < 2.4 and absf(pos.y - d.y) < 1.5


static func in_vault(pos: Vector3) -> bool:
	var c := bank_center()
	return pos.x > c.x - 14.4 and pos.x < c.x - 8.6 and absf(pos.z - c.z) < 14.4 \
			and absf(pos.y - bank_floor()) < 1.5


static func hideout_drop() -> Vector3:
	return CityLayout.block_center(CityLayout.HIDEOUT) + Vector3(0, CityLayout.CURB, 14.5)


static func at_hideout(pos: Vector3) -> bool:
	return _flat(pos, hideout_drop()) < 3.4


static func jail_center() -> Vector3:
	return CityLayout.block_center(CityLayout.POLICE) + Vector3(10.5, CityLayout.CURB, 14.0)


static func in_jail(pos: Vector3) -> bool:
	return _flat(pos, jail_center()) < 4.0


## Where each side starts: robbers at the hideout, cops at the police car park.
static func spawn_for(role: String, peer_id: int) -> Vector3:
	var slot := absi(peer_id) % 8
	match role:
		"robber":
			var h := CityLayout.block_center(CityLayout.HIDEOUT)
			return h + Vector3(6.0 + (slot % 4) * 2.0, CityLayout.CURB + 0.05, 15.5 + (slot / 4) * 2.0)
		"cop":
			var p := CityLayout.block_center(CityLayout.POLICE)
			return p + Vector3(16.0 + (slot % 2) * 2.0, CityLayout.CURB + 0.05, -16.0 + (slot / 2) * 3.0)
	return CityLayout.spawn_point(peer_id).origin


# --- What can a player do now ------------------------------------------------

## The action `id` can start right now: {"kind", "target"} or {} for none.
## Everything happens on foot; a driver can only be arrested once their car
## has (nearly) stopped.
static func available(id: int, players: Dictionary, vault: Dictionary, cars: Array = []) -> Dictionary:
	if not players.has(id):
		return {}
	var p: Dictionary = players[id]
	if p.get("jailed", false) or p.get("down", false) or int(p.get("car", -1)) >= 0:
		return {}
	var bags: int = p.get("bags", 0)
	match p.get("role", ""):
		"robber":
			if bags > 0 and at_hideout(p.pos):
				return {"kind": "deliver", "target": 0}
			var state: int = vault.get("state", Vault.CLOSED)
			var cracker: int = vault.get("cracker", 0)
			if at_vault_door(p.pos) and (state == Vault.CLOSED or (state == Vault.CRACKING and cracker == id)):
				return {"kind": "crack", "target": 0}
			if state == Vault.OPEN and in_vault(p.pos) and bags < MAX_BAGS and int(vault.get("gold", 0)) > 0:
				return {"kind": "grab", "target": 0}
		"cop":
			var best := 0
			var best_d := ARREST_RANGE
			for other in players:
				var q: Dictionary = players[other]
				if other == id or q.get("role", "") != "robber" or q.get("jailed", false) \
						or not (q.get("wanted", false) or q.get("bags", 0) > 0):
					continue
				var d := (q.pos as Vector3).distance_to(p.pos)
				var car := int(q.get("car", -1))
				if car >= 0 and car < cars.size():
					if absf(float(cars[car].speed)) > Vehicles.STOPPED:
						continue  # can't grab someone out of a moving car
					d = Vehicles.distance_to_car(p.pos, cars[car]) + 0.6
				if d < best_d:
					best_d = d
					best = other
			if best != 0:
				return {"kind": "arrest", "target": best}
	return {}


## Can `id` switch to `role`? "" if yes, otherwise the reason.
static func can_take_role(id: int, role: String, players: Dictionary) -> String:
	if not ROLES.has(role):
		return "Unknown role."
	var p: Dictionary = players.get(id, {})
	if p.is_empty():
		return "Not in the city."
	if p.get("jailed", false):
		return "Not while in jail."
	if p.get("bags", 0) > 0 or p.get("wanted", false):
		return "Not while wanted."
	if role == "cop":
		var cops := 0
		var robbers := 0
		for other in players:
			if other == id:
				continue
			match players[other].get("role", ""):
				"cop": cops += 1
				"robber": robbers += 1
		if cops > 0 and cops >= robbers:
			return "Enough cops for now. Play as a robber."
	return ""


static func speed_factor(bags: int) -> float:
	return 1.0 - SLOW_PER_BAG * bags


static func _flat(a: Vector3, b: Vector3) -> float:
	return Vector2(a.x - b.x, a.z - b.z).length()
