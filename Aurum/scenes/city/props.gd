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


# --- Trees -------------------------------------------------------------------

const LEAF_SHADER := """
shader_type spatial;
render_mode cull_disabled;
uniform sampler2D albedo_tex : source_color, filter_linear_mipmap;
uniform vec4 tint : source_color = vec4(1.0);
uniform float sway = 0.02;   // of the tree's height, at the top

void vertex() {
	vec3 root = (MODEL_MATRIX * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
	float h = clamp(VERTEX.y / 12.0, 0.0, 1.0);
	float t = TIME * 1.3 + root.x * 0.21 + root.z * 0.17;
	float flutter = sin(TIME * 7.0 + dot(VERTEX, vec3(1.7, 2.3, 1.1))) * 0.012;
	VERTEX.x += (sin(t) * 0.7 + sin(t * 2.3) * 0.3) * sway * 12.0 * h * h + flutter;
	VERTEX.z += sin(t * 0.8 + 1.3) * sway * 6.0 * h * h + flutter;
}

void fragment() {
	vec4 c = texture(albedo_tex, UV) * tint;
	ALBEDO = c.rgb;
	ALPHA = c.a;
	ALPHA_SCISSOR_THRESHOLD = 0.45;
	ROUGHNESS = 0.8;
	BACKLIGHT = c.rgb * 0.35;
}
"""
static var _leaf_shader: Shader


## Cut-out leaves that move a little in the wind.
static func _leaf_material(tex: Texture2D, tint: Color) -> ShaderMaterial:
	if _leaf_shader == null:
		_leaf_shader = Shader.new()
		_leaf_shader.code = LEAF_SHADER
	var m := ShaderMaterial.new()
	m.shader = _leaf_shader
	m.set_shader_parameter("albedo_tex", tex)
	m.set_shader_parameter("tint", tint)
	return m


const TREES := "res://assets/props/trees.glb"
const TREE_KINDS := 2              ## the file holds two linden trees side by side
const TREE_SPLIT_X := 7.0          ## ... either side of this line

## kind -> Array of [ArrayMesh, Material], standing on the origin, in metres of the file
static var _tree_parts := {}
static var _tree_height := {}


## A whole tree `height` metres tall (kind 0 or 1), its trunk on the origin.
static func tree(kind: int, height: float) -> Node3D:
	_split_trees()
	var holder := Node3D.new()
	holder.name = "Tree_%d" % kind
	var s := height / float(_tree_height[kind])
	for part in _tree_parts[kind]:
		var mi := MeshInstance3D.new()
		mi.mesh = part[0]
		mi.material_override = part[1]
		mi.scale = Vector3.ONE * s
		holder.add_child(mi)
	return holder


## The two trees share their meshes in the file: cut every triangle to the
## tree it belongs to, stand each tree up on its own trunk, and make the
## leaves cut-out (sharp, and drawn in any order) instead of see-through.
static func _split_trees() -> void:
	if not _tree_parts.is_empty():
		return
	var inst := (load(TREES) as PackedScene).instantiate()
	var tools := {}          # "kind|mesh index" -> [SurfaceTool, Material]
	var trunk_base := {}     # kind -> [sum, count] of the lowest trunk points
	var lowest := {}         # kind -> y
	var top := {}            # kind -> y
	var meshes := inst.find_children("*", "MeshInstance3D", true, false)
	for m in meshes.size():
		var mi := meshes[m] as MeshInstance3D
		var t := Transform3D()
		var n: Node = mi
		while n is Node3D:
			t = (n as Node3D).transform * t
			n = n.get_parent()
		var mat := mi.get_active_material(0)
		var bark := mat != null and mat.resource_name.contains("bark")
		if mat is BaseMaterial3D and not bark:
			mat = _leaf_material((mat as BaseMaterial3D).albedo_texture, (mat as BaseMaterial3D).albedo_color)
		var arr: Array = mi.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var normals: PackedVector3Array = arr[Mesh.ARRAY_NORMAL]
		var uvs: PackedVector2Array = arr[Mesh.ARRAY_TEX_UV]
		var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
		for i in range(0, idx.size(), 3):
			var a := t * verts[idx[i]]
			var kind := 0 if a.x < TREE_SPLIT_X else 1
			var key := "%d|%d" % [kind, m]
			if not tools.has(key):
				var st := SurfaceTool.new()
				st.begin(Mesh.PRIMITIVE_TRIANGLES)
				tools[key] = [st, mat]
			var st: SurfaceTool = tools[key][0]
			for j in 3:
				var k := idx[i + j]
				var v := t * verts[k]
				st.set_normal((t.basis * normals[k]).normalized())
				st.set_uv(uvs[k])
				st.add_vertex(v)
				lowest[kind] = minf(lowest.get(kind, INF), v.y)
				top[kind] = maxf(top.get(kind, -INF), v.y)
				if bark:
					if not trunk_base.has(kind):
						trunk_base[kind] = []
					trunk_base[kind].append(v)
	inst.free()
	for kind in TREE_KINDS:
		# The trunk's foot: the middle of the lowest bark points (the
		# leaves hang lower than the trunk starts, so only bark counts).
		var bark_low := INF
		for v in trunk_base[kind]:
			bark_low = minf(bark_low, v.y)
		var foot := Vector3.ZERO
		var count := 0
		for v in trunk_base[kind]:
			if v.y < bark_low + 0.4:
				foot += v
				count += 1
		foot /= maxi(count, 1)
		foot.y = bark_low
		var parts := []
		for key in tools:
			if not (key as String).begins_with("%d|" % kind):
				continue
			var st: SurfaceTool = tools[key][0]
			var mesh := st.commit()
			# Move the tree onto the origin.
			var arrays := mesh.surface_get_arrays(0)
			var vs: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
			for i in vs.size():
				vs[i] -= foot
			arrays[Mesh.ARRAY_VERTEX] = vs
			var moved := ArrayMesh.new()
			moved.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
			parts.append([moved, tools[key][1]])
		_tree_parts[kind] = parts
		_tree_height[kind] = top[kind] - bark_low
