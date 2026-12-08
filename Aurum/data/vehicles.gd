class_name Vehicles
## The cars of the city: the kinds, how they drive, and where each one is
## parked when the city starts. Every device works out the same list from the
## city seed, so only the moving cars have to be sent over the network.

const MAX_SPEED := 36.0          ## m/s; the server refuses anything faster
const ENTER_RANGE := 2.2         ## from the side of the car
const STOPPED := 3.0             ## m/s; a driver this slow can be arrested

## model: file in assets/vehicles; top: m/s forward; accel: m/s^2; grip:
## how sharply it turns.
const KINDS := {
	"police": {"name": "Police cruiser", "model": "police", "top": 33.0, "accel": 10.0, "grip": 1.0, "cops_only": true},
	"sedan": {"name": "Fairheaven LT", "model": "sedan", "top": 30.0, "accel": 9.0, "grip": 0.95, "cops_only": false},
	"hatch": {"name": "Milano", "model": "hatch", "top": 26.0, "accel": 9.5, "grip": 1.1, "cops_only": false},
	"taxi": {"name": "Taxi", "model": "taxi", "top": 28.0, "accel": 8.0, "grip": 0.9, "cops_only": false},
}

const CIVILIAN := ["sedan", "hatch", "taxi", "hatch", "sedan"]
const CIVILIAN_COUNT := 14


## Every car at the start: [{"kind", "pos", "yaw"}]. Index = car id.
static func spawns() -> Array:
	var out: Array = []
	var y := CityLayout.CURB
	# Police cruisers in the station's car park, noses to the street.
	var police := CityLayout.block_center(CityLayout.POLICE)
	for z in [-0.5, 4.5, 9.5]:
		out.append({"kind": "police", "pos": police + Vector3(13.5, y, z), "yaw": PI * 0.5})
	# Two getaway cars on the street outside the hideout.
	var hide := CityLayout.block_center(CityLayout.HIDEOUT)
	var lane := CityLayout.BLOCK * 0.5 + 2.4
	out.append({"kind": "sedan", "pos": hide + Vector3(3.0, 0, lane), "yaw": -PI * 0.5})
	out.append({"kind": "hatch", "pos": hide + Vector3(11.0, 0, lane), "yaw": -PI * 0.5})
	# Cars parked along the streets, at the kerb, away from the crossings.
	var rng := RandomNumberGenerator.new()
	rng.seed = CityLayout.SEED + 31337
	var used := {"1_5_-1_true": true}   # the hideout's getaway cars are there
	var tries := 0
	while out.size() < 5 + CIVILIAN_COUNT and tries < 400:
		tries += 1
		var street := rng.randi_range(1, CityLayout.BLOCKS - 1)     # inner streets
		var segment := rng.randi_range(0, CityLayout.BLOCKS - 1)
		var side := 1.0 if rng.randf() < 0.5 else -1.0
		var along_x := rng.randf() < 0.5
		var key := "%d_%d_%d_%s" % [street, segment, side, along_x]
		if used.has(key):
			continue
		used[key] = true
		var c := (street - CityLayout.BLOCKS * 0.5) * CityLayout.PITCH
		var mid := (segment - CityLayout.BLOCKS * 0.5) * CityLayout.PITCH + CityLayout.PITCH * 0.5
		var t := mid + rng.randf_range(-11.0, 11.0)
		var off := c + side * (CityLayout.STREET * 0.5 - 1.6)
		# Drive on the right: each side faces its own way.
		var pos := Vector3(t, 0, off) if along_x else Vector3(off, 0, t)
		var yaw: float
		if along_x:
			yaw = PI * 0.5 if side < 0 else -PI * 0.5
		else:
			yaw = 0.0 if side > 0 else PI
		out.append({"kind": CIVILIAN[out.size() % CIVILIAN.size()], "pos": pos, "yaw": yaw})
	return out


## Fresh state for every car, as the server keeps it.
static func initial_state() -> Array:
	var cars: Array = []
	for s in spawns():
		cars.append({"kind": s.kind, "pos": s.pos, "yaw": s.yaw, "speed": 0.0, "steer": 0.0, "driver": 0})
	return cars


## Can player `p` (a Net.players entry) take car `car` now? "" if yes.
static func can_enter(p: Dictionary, car: Dictionary) -> String:
	if p.get("jailed", false):
		return "Not from jail."
	if p.get("down", false):
		return "You are down."
	if str(p.get("role", "")) == "":
		return "Choose a side first."
	if int(p.get("car", -1)) >= 0:
		return "Already driving."
	if int(car.get("driver", 0)) != 0:
		return "Someone is driving it."
	if KINDS[car.kind].cops_only and p.get("role", "") != "cop":
		return "Police only."
	return ""


## The car `p` stands next to (or -1), the closest one within reach.
static func nearest(p: Dictionary, cars: Array) -> int:
	var best := -1
	var best_d := INF
	var pos: Vector3 = p.get("pos", Vector3.ZERO)
	for i in cars.size():
		var c: Dictionary = cars[i]
		var d := distance_to_car(pos, c)
		if d < ENTER_RANGE and d < best_d:
			best_d = d
			best = i
	return best


## Distance from a point to the side of a car (0 inside it).
static func distance_to_car(pos: Vector3, car: Dictionary) -> float:
	var local := Basis(Vector3.UP, car.yaw).inverse() * (pos - (car.pos as Vector3))
	if absf(local.y) > 2.5:
		return INF
	var half := Vector2(1.0, 2.6)   # half width, half length (big enough for all kinds)
	var dx := maxf(absf(local.x) - half.x, 0.0)
	var dz := maxf(absf(local.z) - half.y, 0.0)
	return Vector2(dx, dz).length()


## Where the driver stands after getting out: by the driver's door.
static func exit_point(car: Dictionary) -> Vector3:
	var b := Basis(Vector3.UP, car.yaw)
	return (car.pos as Vector3) + b * Vector3(1.9, 0.15, 0.4)
