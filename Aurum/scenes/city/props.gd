class_name Props
## Loads the prop models (gold, money, street furniture, the pistol) and
## fits each one to a real-world size, whatever units its file was made in.

const GOLD_BARS := "res://assets/props/goldbars.glb"
const MONEY_BAG := "res://assets/props/moneybag.glb"
const CASH := "res://assets/props/cashstacks.glb"
const TRASH_CAN := "res://assets/props/trashcan.glb"
const BENCH := "res://assets/props/bench.glb"
const HYDRANT := "res://assets/props/hydrant.glb"
const PISTOL := "res://assets/weapons/pistol.glb"

const PISTOL_LENGTH := 0.21       ## metres, muzzle to the back of the slide

## path -> [PackedScene, AABB of the raw model]
static var _cache := {}


## The model at `path`, scaled so that its size along `axis` (0 x, 1 y, 2 z;
## -1 for the longest side) is `size` metres, standing on the origin with its
## middle above it.
static func fitted(path: String, size: float, axis: int = -1) -> Node3D:
	var entry := _load(path)
	var box: AABB = entry[1]
	var length: float = box.size[axis] if axis >= 0 else maxf(box.size.x, maxf(box.size.y, box.size.z))
	var s := size / maxf(length, 0.0001)
	var c := box.get_center()
	var holder := Node3D.new()
	holder.add_child(_scaled(entry[0], s, -Vector3(c.x, box.position.y, c.z) * s))
	return holder


## Size of a fitted model (as `fitted` would make it).
static func fitted_size(path: String, size: float, axis: int = -1) -> Vector3:
	var box: AABB = _load(path)[1]
	var length: float = box.size[axis] if axis >= 0 else maxf(box.size.x, maxf(box.size.y, box.size.z))
	return box.size * (size / maxf(length, 0.0001))


## The pistol: barrel along -Z (where a Node3D looks), the grip at the origin.
## The muzzle is at `pistol_muzzle()`.
static func pistol() -> Node3D:
	var entry := _load(PISTOL)
	var box: AABB = entry[1]
	var s := PISTOL_LENGTH / box.size.z
	# Grip: near the back, a little below the slide.
	var grip := Vector3(box.get_center().x, box.position.y + box.size.y * 0.55, box.position.z + box.size.z * 0.18)
	var mid := _scaled(entry[0], s, Basis(Vector3.UP, PI) * (-grip * s))
	# The file points the barrel along +Z: turn it round.
	mid.rotation.y = PI
	var holder := Node3D.new()
	holder.name = "Pistol"
	holder.add_child(mid)
	return holder


static func _scaled(scene: PackedScene, s: float, offset: Vector3) -> Node3D:
	var mid := Node3D.new()
	mid.scale = Vector3.ONE * s
	mid.position = offset
	mid.add_child(scene.instantiate())
	return mid


static func pistol_muzzle() -> Vector3:
	var box: AABB = _load(PISTOL)[1]
	var s := PISTOL_LENGTH / box.size.z
	return Vector3(0, box.size.y * 0.3 * s, -box.size.z * 0.82 * s)


## Every mesh in the model, collected once: [scene, AABB in the model's space].
static func _load(path: String) -> Array:
	if _cache.has(path):
		return _cache[path]
	var scene: PackedScene = load(path)
	var inst := scene.instantiate() as Node3D
	var box := AABB()
	var first := true
	for mi in inst.find_children("*", "MeshInstance3D", true, false):
		var t := Transform3D()
		var n: Node = mi
		while n is Node3D:  # up to and including the model's root
			t = (n as Node3D).transform * t
			n = n.get_parent()
		var b: AABB = t * (mi as MeshInstance3D).get_aabb()
		box = b if first else box.merge(b)
		first = false
	inst.free()
	_cache[path] = [scene, box]
	return _cache[path]
