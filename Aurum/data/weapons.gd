class_name Weapons
## Guns and health: what a pistol does, who may shoot whom, and whether a
## shot really hits. Shared by the server (which decides every hit) and the
## players (who show the shot at once).
##
## Cops may shoot robbers the police are after (wanted, or carrying gold);
## robbers may shoot cops. Nobody shoots their own side, people in cars, or
## people who are already down. At 0 health a player goes down: a downed
## robber can't run and is easy to arrest; a downed cop gets back up at the
## station.

const MAX_HEALTH := 100
const DAMAGE := 25
const FIRE_GAP := 0.3            ## seconds between shots
const MAG := 12
const RELOAD_TIME := 1.6
const RANGE := 70.0
const HIT_RADIUS := 0.45         ## around the body's centre line
const LAG_SLACK := 0.9           ## extra metres the server allows for movement in flight
const MUZZLE_SLACK := 2.5        ## how far from the shooter a shot may start

const REGEN_DELAY := 8.0         ## seconds without being hit before healing
const REGEN_RATE := 6.0          ## health per second
const COP_DOWN_TIME := 10.0      ## then back at the station
const ROBBER_DOWN_TIME := 15.0   ## then up again with GET_UP_HEALTH, unless arrested
const GET_UP_HEALTH := 40

## Chest height: where shots start from and aim at.
const CHEST := 1.35

## Every gun. Everyone has the pistol; the rest are bought at the gun store
## with city cash (see Shop). "auto": keeps firing while the trigger is held.
const GUNS := {
	"pistol": {"name": "Pistol", "price": 0, "damage": DAMAGE, "gap": FIRE_GAP, "mag": MAG,
			"reload": RELOAD_TIME, "range": RANGE, "auto": false},
	"ak": {"name": "AK-47", "price": 15000, "damage": 20, "gap": 0.11, "mag": 30,
			"reload": 2.4, "range": 110.0, "auto": true},
}
const GUN_ORDER := ["pistol", "ak"]   ## the order Q goes through them
const MAX_RANGE := 110.0                ## the longest any gun reaches

## Body armour: soaks up damage before health does.
const MAX_ARMOR := 50
const ARMOR_PRICE := 4000


## The stats of a gun by kind (the pistol for anything unknown).
static func gun(kind: String) -> Dictionary:
	return GUNS.get(kind, GUNS.pistol)


## The guns a player owns, as a clean list (always with the pistol first).
static func owned(p: Dictionary) -> Array:
	var out := ["pistol"]
	var list = p.get("guns", [])
	if list is Array:
		for k in GUN_ORDER:
			if k != "pistol" and list.has(k):
				out.append(k)
	return out


## After the gun `current` ("" when holstered), the next one Q gives: through the
## owned guns, then holstered ("").
static func next_gun(p: Dictionary, current: String) -> String:
	var list := owned(p)
	if current == "":
		return list[0]
	var i := list.find(current)
	return list[i + 1] if i >= 0 and i + 1 < list.size() else ""


## May `shooter` hurt `target` (Net.players entries)? "" if yes.
static func can_hit(shooter: Dictionary, target: Dictionary) -> String:
	if not can_shoot(shooter):
		return "You can't shoot now."
	if target.get("jailed", false) or target.get("down", false) or int(target.get("car", -1)) >= 0:
		return "No target."
	match [str(shooter.get("role", "")), str(target.get("role", ""))]:
		["cop", "robber"]:
			if target.get("wanted", false) or int(target.get("bags", 0)) > 0:
				return ""
			return "Only wanted robbers."
		["robber", "cop"]:
			return ""
	return "Not your enemy."


## Can this player fire at all (has a side, not down, jailed or driving)?
static func can_shoot(p: Dictionary) -> bool:
	return str(p.get("role", "")) != "" and not p.get("jailed", false) and not p.get("down", false) \
			and int(p.get("car", -1)) < 0


## Distance from the ray to the target's body (a line from knees to head),
## and how far along the ray that closest point is.
static func ray_to_body(origin: Vector3, dir: Vector3, feet: Vector3) -> Vector2:
	var a := feet + Vector3(0, 0.35, 0)
	var b := feet + Vector3(0, 1.65, 0)
	# Closest points between the ray and the body segment.
	var d := dir.normalized()
	var u := b - a
	var w := origin - a
	var uu := u.dot(u)
	var ud := u.dot(d)
	var wu := w.dot(u)
	var wd := w.dot(d)
	var denom := uu - ud * ud
	var s := clampf((wu - ud * wd) / denom, 0.0, 1.0) if absf(denom) > 0.0001 else 0.0
	var t := maxf((s * ud - wd), 0.0)
	var on_body := a + u * s
	var on_ray := origin + d * t
	return Vector2(on_body.distance_to(on_ray), t)


## Does a shot from `origin` along `dir` hit someone standing at `feet`?
static func hits(origin: Vector3, dir: Vector3, feet: Vector3, slack: float = 0.0, reach: float = RANGE) -> bool:
	var r := ray_to_body(origin, dir, feet)
	return r.x <= HIT_RADIUS + slack and r.y <= reach


## Health after resting `seconds` without being hit.
static func regen(hp: float, seconds_since_hit: float, delta: float) -> float:
	if seconds_since_hit < REGEN_DELAY or hp <= 0.0:
		return hp
	return minf(float(MAX_HEALTH), hp + REGEN_RATE * delta)
