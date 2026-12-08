class_name CityLayout
## The plan of the city: a grid of blocks with streets between them, and which
## block holds which landmark. Everything comes from a fixed seed, so every
## device builds exactly the same city and only players need to be sent.

const SEED := 20261208
const BLOCKS := 6            ## blocks per side
const BLOCK := 48.0          ## block size, sidewalk included (m)
const STREET := 14.0         ## street width, curb to curb (m)
const PITCH := BLOCK + STREET
const SIDEWALK := 4.0
const CURB := 0.12           ## sidewalk height; low enough to walk up
const FLOOR := 3.5           ## storey height, matches the window texture

## Special blocks, by grid cell.
const BANK := Vector2i(2, 2)
const PLAZA := Vector2i(3, 2)
const POLICE := Vector2i(0, 4)
const HIDEOUT := Vector2i(5, 0)
const PARK := Vector2i(3, 4)
const GUN_STORE := Vector2i(3, 3)


## Total size of the city, outer streets included.
static func size() -> float:
	return BLOCKS * PITCH + STREET


static func half_size() -> float:
	return size() * 0.5


## Centre of a block on the ground.
static func block_center(cell: Vector2i) -> Vector3:
	var o := (BLOCKS - 1) * 0.5
	return Vector3((cell.x - o) * PITCH, 0.0, (cell.y - o) * PITCH)


static func block_kind(cell: Vector2i) -> String:
	match cell:
		BANK: return "bank"
		PLAZA: return "plaza"
		POLICE: return "police"
		HIDEOUT: return "hideout"
		PARK: return "park"
		GUN_STORE: return "gunstore"
	return "city"


## Where a player appears: around the plaza fountain, facing the bank.
static func spawn_point(peer_id: int) -> Transform3D:
	var c := block_center(PLAZA)
	var slot := absi(peer_id) % 16
	var angle := TAU * slot / 16.0
	var r := 9.0 + float(slot % 2) * 3.0
	var pos := c + Vector3(cos(angle) * r, CURB + 0.05, sin(angle) * r)
	var to_bank := block_center(BANK) - pos
	var yaw := atan2(to_bank.x, to_bank.z)
	return Transform3D(Basis(Vector3.UP, yaw), pos)


## Same random numbers on every device, per block.
static func rng_for(cell: Vector2i) -> RandomNumberGenerator:
	var rng := RandomNumberGenerator.new()
	rng.seed = SEED + cell.x * 7919 + cell.y * 104729
	return rng
