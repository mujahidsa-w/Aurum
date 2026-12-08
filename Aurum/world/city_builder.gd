class_name CityBuilder
extends Node3D
## Builds the city from CityLayout: streets, sidewalks, buildings with lit
## windows, the bank, the plaza, the police station, the hideout and a park.
##
## Boxes that share a material are merged into one mesh, so the whole city is
## a few dozen draw calls. Small repeated things (lamps, trees, road markings)
## use MultiMesh. One StaticBody3D holds all the collision.


var _rng := RandomNumberGenerator.new()
var _tools := {}        ## material name -> SurfaceTool
var _mats := {}         ## material name -> Material
var _body: StaticBody3D
var _multi := {}        ## "mesh|material" -> Array[Transform3D]
var _multi_mesh := {}   ## same key -> Mesh
var _props := {}        ## "path|size|axis" -> Array[Transform3D] of model props (see Props)

var _shape_count: int = 0

## Parts the city changes during play.
var vault_door: AnimatableBody3D
var gold_stacks: Array[Node3D] = []
var alarm_lights: Array[OmniLight3D] = []


func build() -> void:
	_rng.seed = CityLayout.SEED
	_make_materials()
	_body = StaticBody3D.new()
	_body.name = "Collision"
	add_child(_body)

	_build_ground()
	for x in CityLayout.BLOCKS:
		for y in CityLayout.BLOCKS:
			_build_block(Vector2i(x, y))
	_build_markings()
	_build_bounds()
	_build_outskirts()
	_flush()
	_flush_props()


## Number of collision boxes, for tests.
func shape_count() -> int:
	return _shape_count


# --- Ground and streets ------------------------------------------------------

func _build_ground() -> void:
	var h := CityLayout.half_size()
	# Asphalt over the whole city, grass beyond it.
	_box(AABB(Vector3(-h, -0.5, -h), Vector3(h * 2, 0.5, h * 2)), "asphalt")
	# Grass in four strips around the city (never under it: two surfaces that
	# close together flicker when seen from far away).
	var g := h + 400.0
	_box(AABB(Vector3(-g, -0.5, -g), Vector3(g * 2, 0.5, g - h)), "grass", "", false)
	_box(AABB(Vector3(-g, -0.5, h), Vector3(g * 2, 0.5, g - h)), "grass", "", false)
	_box(AABB(Vector3(-g, -0.5, -h), Vector3(g - h, 0.5, h * 2)), "grass", "", false)
	_box(AABB(Vector3(h, -0.5, -h), Vector3(g - h, 0.5, h * 2)), "grass", "", false)
	var floor_shape := BoxShape3D.new()
	floor_shape.size = Vector3(g * 2, 1.0, g * 2)
	_add_shape(floor_shape, Vector3(0, -1.0, 0))


func _street_centers() -> Array[float]:
	var out: Array[float] = []
	for k in CityLayout.BLOCKS + 1:
		out.append((k - CityLayout.BLOCKS * 0.5) * CityLayout.PITCH)
	return out


func _build_markings() -> void:
	var centers := _street_centers()
	var h := CityLayout.half_size()
	var near_crossing := func(v: float) -> bool:
		for c in centers:
			if absf(v - c) < CityLayout.STREET * 0.5 + 3.5:
				return true
		return false
	var dash := Vector3(3.0, 0.02, 0.18)
	for c in centers:
		var x := -h
		while x < h:
			if not near_crossing.call(x):
				_instance("dash", "paint", Transform3D(Basis(), Vector3(x, 0.01, c)))
				_instance("dash", "paint", Transform3D(Basis(Vector3.UP, PI * 0.5), Vector3(c, 0.01, x)))
			x += 6.0
	# Zebra crossings on every side of every crossing.
	var off := CityLayout.STREET * 0.5 + 1.8
	for cx in centers:
		for cz in centers:
			for side in [Vector2(1, 0), Vector2(-1, 0), Vector2(0, 1), Vector2(0, -1)]:
				var px: float = cx + side.x * off
				var pz: float = cz + side.y * off
				if absf(px) > h - 1.0 or absf(pz) > h - 1.0:
					continue
				var along_x: bool = side.x != 0.0  # stripes run along the street
				for i in 7:
					var t := (i - 3) * 1.8
					var pos := Vector3(px, 0.01, pz + t) if along_x else Vector3(px + t, 0.01, pz)
					var b := Basis() if along_x else Basis(Vector3.UP, PI * 0.5)
					_instance("zebra", "paint", Transform3D(b, pos))
	_multi_mesh["dash|paint"] = _box_mesh(dash)
	_multi_mesh["zebra|paint"] = _box_mesh(Vector3(2.6, 0.02, 0.9))


func _build_bounds() -> void:
	var h := CityLayout.half_size()
	for side in [Vector3(1, 0, 0), Vector3(-1, 0, 0), Vector3(0, 0, 1), Vector3(0, 0, -1)]:
		var s := BoxShape3D.new()
		s.size = Vector3(1, 40, h * 2 + 2) if side.x != 0.0 else Vector3(h * 2 + 2, 40, 1)
		_add_shape(s, side * (h + 0.5) + Vector3(0, 20, 0))


## Buildings beyond the city edge (no collision): a skyline instead of an
## empty plain. Players cannot reach them.
func _build_outskirts() -> void:
	var h := CityLayout.half_size()
	for ring in 2:
		var dist := h + 22.0 + ring * 34.0
		var x := -dist
		while x < dist:
			for side in 4:
				var w := _rng.randf_range(14.0, 26.0)
				var d := _rng.randf_range(14.0, 24.0)
				var floors := _rng.randi_range(4, 10 + ring * 8)
				var b := Basis(Vector3.UP, side * PI * 0.5)
				var pos := b * Vector3(x, 0, dist)
				var size := b * Vector3(w, 0, d)
				var lot := AABB(Vector3(pos.x - absf(size.x) * 0.5, 0, pos.z - absf(size.z) * 0.5), Vector3(absf(size.x), 0, absf(size.z)))
				var style := "facade_%d" % _rng.randi_range(0, 3)
				_box(AABB(lot.position, Vector3(lot.size.x, floors * CityLayout.FLOOR, lot.size.z)), style, "roof", false)
			x += _rng.randf_range(26.0, 34.0)


# --- Blocks ------------------------------------------------------------------

func _build_block(cell: Vector2i) -> void:
	var c := CityLayout.block_center(cell)
	var half := CityLayout.BLOCK * 0.5
	var kind := CityLayout.block_kind(cell)
	var rng := CityLayout.rng_for(cell)
	var slab_mat := "plaza" if kind == "plaza" else "sidewalk"
	_box(AABB(c + Vector3(-half, 0, -half), Vector3(CityLayout.BLOCK, CityLayout.CURB, CityLayout.BLOCK)), slab_mat)
	if kind != "plaza" and kind != "park":
		_street_furniture(c, half)
	match kind:
		"bank": _build_bank(c)
		"plaza": _build_plaza(c)
		"police": _build_police(c, rng)
		"hideout": _build_hideout(c)
		"park": _build_park(c, rng)
		"gunstore": _build_gun_store(c, rng)
		_: _build_city_block(c, rng)


## Lamps and trees along the four edges of a block.
func _street_furniture(c: Vector3, half: float) -> void:
	var inset := half - 0.7
	for side in 4:
		var yaw := side * PI * 0.5
		var b := Basis(Vector3.UP, yaw)
		var i := 0
		var t := -half + 6.0
		while t <= half - 6.0:
			var local := Vector3(t, 0, inset)  # along +x, on the +z edge
			var pos := c + b * local + Vector3(0, CityLayout.CURB, 0)
			if i % 2 == 0:
				_lamp(pos, b)
				# A bin by every lamp.
				_prop(Props.TRASH_CAN, 0.85, 1, Transform3D(b, c + b * Vector3(t + 1.1, 0, inset) + Vector3(0, CityLayout.CURB, 0)),
						Vector3(0.5, 0.85, 0.5))
			else:
				_tree(pos, 0.8 + _rng.randf() * 0.4)
				# Every other tree has a bench beside it, facing the street.
				if i % 4 == 1 and t + 4.5 <= half - 3.0:
					var seat := Transform3D(b, c + b * Vector3(t + 4.5, 0, inset - 0.1) + Vector3(0, CityLayout.CURB, 0))
					_prop(Props.BENCH, 1.9, 0, seat, (b * Vector3(1.9, 0.9, 0.7)).abs())
			t += 9.0
			i += 1
		# A fire hydrant near one corner of each side.
		_prop(Props.HYDRANT, 0.8, 1, Transform3D(b, c + b * Vector3(-half + 2.2, 0, inset + 0.15) + Vector3(0, CityLayout.CURB, 0)),
				Vector3(0.35, 0.8, 0.35))


func _lamp(pos: Vector3, facing: Basis) -> void:
	_instance("pole", "metal", Transform3D(Basis(), pos + Vector3(0, 3.2, 0)))
	_instance("lamp_head", "lamp", Transform3D(facing, pos + facing * Vector3(0, 6.3, 0.6)))
	var s := BoxShape3D.new()
	s.size = Vector3(0.25, 6.4, 0.25)
	_add_shape(s, pos + Vector3(0, 3.2, 0))


func _tree(pos: Vector3, size: float) -> void:
	# A real linden: one of two shapes, turned and sized a little differently.
	var turn := _rng.randf() * TAU
	var kind := int(absf(pos.x * 7.0 + pos.z * 13.0)) % Props.TREE_KINDS
	# The model is a broad park tree: slimmer suits a city street.
	var xf := Transform3D(Basis(Vector3.UP, turn) * Basis.from_scale(Vector3(0.6, 1.0, 0.6) * size), pos)
	var key := "tree|%d" % kind
	if not _props.has(key):
		_props[key] = []
	_props[key].append(xf)
	var s := BoxShape3D.new()
	s.size = Vector3(0.6, 3.0, 0.6) * size
	_add_shape(s, pos + Vector3(0, 1.5 * size, 0))


func _build_city_block(c: Vector3, rng: RandomNumberGenerator) -> void:
	var inner := CityLayout.BLOCK * 0.5 - CityLayout.SIDEWALK
	var base_y := CityLayout.CURB
	if rng.randf() < 0.22:
		_building(AABB(c + Vector3(-inner + 1, base_y, -inner + 1), Vector3((inner - 1) * 2, 0, (inner - 1) * 2)),
				rng.randi_range(12, 22), rng)
		return
	for ix in 2:
		for iz in 2:
			var x0 := -inner + ix * inner
			var z0 := -inner + iz * inner
			var pad := 0.8
			var lot := AABB(c + Vector3(x0 + pad, base_y, z0 + pad), Vector3(inner - pad * 2, 0, inner - pad * 2))
			_building(lot, rng.randi_range(3, 12), rng)


## A building on a lot: shop floor, office floors with windows, maybe a
## setback tower on top, and some roof clutter.
func _building(lot: AABB, floors: int, rng: RandomNumberGenerator) -> void:
	var style := "facade_%d" % rng.randi_range(0, 3)
	var y := lot.position.y
	var ground_h := CityLayout.FLOOR * 1.2
	_box(AABB(Vector3(lot.position.x, y, lot.position.z), Vector3(lot.size.x, ground_h, lot.size.z)),
			"shop", "roof")
	y += ground_h
	var body_h := (floors - 1) * CityLayout.FLOOR
	var inset := 0.35
	var body := AABB(Vector3(lot.position.x + inset, y, lot.position.z + inset),
			Vector3(lot.size.x - inset * 2, body_h, lot.size.z - inset * 2))
	_box(body, style, "roof")
	y += body_h
	if floors >= 9 and rng.randf() < 0.55:
		var step := minf(body.size.x, body.size.z) * 0.18
		var top_floors := rng.randi_range(2, maxi(2, floors / 3))
		var top := AABB(Vector3(body.position.x + step, y, body.position.z + step),
				Vector3(body.size.x - step * 2, top_floors * CityLayout.FLOOR, body.size.z - step * 2))
		_box(top, style, "roof")
		y += top.size.y
		body = top
	# Parapet and a rooftop machine room.
	_box(AABB(Vector3(body.position.x, y, body.position.z), Vector3(body.size.x, 0.6, 0.3)), "roof_edge")
	_box(AABB(Vector3(body.position.x, y, body.end.z - 0.3), Vector3(body.size.x, 0.6, 0.3)), "roof_edge")
	var box_size := Vector3(rng.randf_range(2.5, 5.0), rng.randf_range(1.5, 3.0), rng.randf_range(2.5, 5.0))
	if box_size.x < body.size.x - 2 and box_size.z < body.size.z - 2:
		var bp := Vector3(rng.randf_range(body.position.x + 1, body.end.x - box_size.x - 1), y,
				rng.randf_range(body.position.z + 1, body.end.z - box_size.z - 1))
		_box(AABB(bp, box_size), "roof_edge", "", false)


# --- Landmarks ---------------------------------------------------------------

## The bank faces the plaza (+x): steps, a portico, a hall with a counter,
## and at the back the vault behind a heavy sliding door.
func _build_bank(c: Vector3) -> void:
	var y := CityLayout.CURB
	# Stepped stone base; each step is low enough to walk up.
	var step := (Heist.bank_floor() - CityLayout.CURB) / 4.0
	for i in 4:
		var grow := (3 - i) * 0.9
		_box(AABB(c + Vector3(-15 - grow, y + i * step, -17 - grow), Vector3(30 + grow * 2, step, 34 + grow * 2)), "stone")
	y = Heist.bank_floor()
	const H := 13.0
	const T := 0.6
	var x0 := c.x - 15.0
	var x1 := c.x + 9.0
	var z0 := c.z - 15.0
	var z1 := c.z + 15.0
	# Hall walls, with a 5 m wide entrance facing the plaza.
	_box(AABB(Vector3(x0, y, z0), Vector3(x1 - x0, H, T)), "stone_wall")
	_box(AABB(Vector3(x0, y, z1 - T), Vector3(x1 - x0, H, T)), "stone_wall")
	_box(AABB(Vector3(x0, y, z0 + T), Vector3(T, H, z1 - z0 - T * 2)), "stone_wall")
	var door := 2.5
	_box(AABB(Vector3(x1 - T, y, z0 + T), Vector3(T, H, c.z - door - z0 - T)), "stone_wall")
	_box(AABB(Vector3(x1 - T, y, c.z + door), Vector3(T, H, z1 - T - c.z - door)), "stone_wall")
	_box(AABB(Vector3(x1 - T, y + 5.5, c.z - door), Vector3(T, H - 5.5, door * 2)), "stone_wall")
	_box(AABB(Vector3(x0, y + H, z0), Vector3(x1 - x0, 0.6, z1 - z0)), "roof_edge", "roof", true, "ceiling")
	_box(AABB(Vector3(x0 + T, y, z0 + T), Vector3(x1 - x0 - T * 2, 0.02, z1 - z0 - T * 2)), "marble", "", false)
	# Counter.
	_box(AABB(Vector3(c.x + 1.0, y, c.z - 9.0), Vector3(1.2, 1.1, 18.0)), "wood")
	_box(AABB(Vector3(c.x + 0.9, y + 1.1, c.z - 9.1), Vector3(1.4, 0.08, 18.2)), "marble", "", false)
	# Cash on the counter.
	for z in [-6.5, -1.2, 3.8, 7.0]:
		_prop(Props.CASH, 0.8, -1, Transform3D(Basis(Vector3.UP, z * 0.7), Vector3(c.x + 1.55, y + 1.18, c.z + z)))
	# Vault wall with a 4 m opening for the door.
	var vx := c.x - 8.6
	_box(AABB(Vector3(vx, y, z0 + T), Vector3(0.6, H, c.z - 2.0 - z0 - T)), "vault_wall")
	_box(AABB(Vector3(vx, y, c.z + 2.0), Vector3(0.6, H, z1 - T - c.z - 2.0)), "vault_wall")
	_box(AABB(Vector3(vx, y + 4.0, c.z - 2.0), Vector3(0.6, H - 4.0, 4.0)), "vault_wall")
	for z in [c.z - 2.25, c.z + 2.0]:
		_box(AABB(Vector3(vx + 0.6, y, z), Vector3(0.08, 4.25, 0.25)), "gold", "", false)
	_box(AABB(Vector3(vx + 0.6, y + 4.0, c.z - 2.25), Vector3(0.08, 0.25, 4.5)), "gold", "", false)
	_build_vault_door()
	_zone_ring(Heist.vault_door() + Vector3(1.6, 0.03, 0), 2.4, Color(1.0, 0.75, 0.25))
	_build_gold(c, y)
	# Warm light in the hall, red alarm lights in the vault room.
	for z in [-6.0, 6.0]:
		var lamp := OmniLight3D.new()
		lamp.position = Vector3(c.x - 1.0, y + 9.0, c.z + z)
		lamp.light_color = Color(1.0, 0.85, 0.65)
		lamp.light_energy = 1.4
		lamp.omni_range = 16.0
		add_child(lamp)
	var vault_lamp := OmniLight3D.new()
	vault_lamp.position = Vector3(c.x - 11.5, y + 6.0, c.z)
	vault_lamp.light_color = Color(1.0, 0.9, 0.75)
	vault_lamp.light_energy = 0.9
	vault_lamp.omni_range = 14.0
	add_child(vault_lamp)
	for z in [-8.0, 8.0]:
		var red := OmniLight3D.new()
		red.position = Vector3(c.x - 11.5, y + 5.0, c.z + z)
		red.light_color = Color(1.0, 0.12, 0.08)
		red.light_energy = 0.0
		red.omni_range = 12.0
		add_child(red)
		alarm_lights.append(red)
	# Portico: columns, beam, gold trim.
	var front_x := c.x + 13.5
	y = Heist.bank_floor()
	for i in 6:
		var z := c.z - 12.5 + i * 5.0
		_box(AABB(Vector3(front_x - 0.7, y, z - 0.7), Vector3(1.4, 10.5, 1.4)), "stone")
	_box(AABB(Vector3(c.x + 9, y + 10.5, c.z - 15), Vector3(6, 2.5, 30)), "stone", "roof", true, "ceiling")
	_box(AABB(Vector3(c.x + 14.95, y + 10.9, c.z - 15), Vector3(0.12, 0.35, 30)), "gold", "", false)
	_box(AABB(Vector3(c.x + 14.95, y + 12.15, c.z - 15), Vector3(0.12, 0.2, 30)), "gold", "", false)
	_sign("AURUM BANK", Vector3(c.x + 15.1, y + 11.55, c.z), Basis(Vector3.UP, PI * 0.5), 260, Color("f5c542"))


## The vault door slides into the wall when the vault is cracked.
func _build_vault_door() -> void:
	var door := AnimatableBody3D.new()
	door.name = "VaultDoor"
	door.sync_to_physics = false
	door.position = Heist.vault_door() + Vector3(0.0, 2.0, 0.0)
	var cs := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3(0.45, 4.0, 4.0)
	cs.shape = shape
	door.add_child(cs)
	var slab := MeshInstance3D.new()
	slab.mesh = _box_mesh(shape.size)
	slab.material_override = _mats["steel"]
	door.add_child(slab)
	var wheel := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.55
	torus.outer_radius = 0.7
	wheel.mesh = torus
	wheel.material_override = _mats["gold"]
	wheel.rotation = Vector3(0, 0, PI * 0.5)
	wheel.position = Vector3(0.3, 0, 0)
	door.add_child(wheel)
	add_child(door)
	vault_door = door


## Gold bars on pallets in the vault; the city shows as many as are left.
func _build_gold(c: Vector3, y: float) -> void:
	var pallet := _box_mesh(Vector3(1.2, 0.15, 0.9))
	var bars_h: float = Props.fitted_size(Props.GOLD_BARS, 0.45).y
	var layout: Array[Transform3D] = []
	for layer in 3:
		for gx in [-0.28, 0.28]:
			for gz in [-0.22, 0.22]:
				if layer == 2 and gz > 0.0:
					continue  # a smaller top layer
				var turn := Basis(Vector3.UP, PI * 0.5 * ((layer + int(gx > 0.0)) % 2) + 0.05 * gz)
				layout.append(Transform3D(turn, Vector3(gx, 0.15 + layer * bars_h, gz + (0.11 if layer == 2 else 0.0))))
	for i in Heist.GOLD_MAX:
		var stack := Node3D.new()
		stack.name = "Gold_%d" % i
		stack.position = Vector3(c.x - 13.4 + (i % 3) * 1.6, y, c.z - 5.0 + (i / 3) * 3.2)
		var base := MeshInstance3D.new()
		base.mesh = pallet
		base.material_override = _mats["wood"]
		base.position.y = 0.075
		stack.add_child(base)
		stack.add_child(_prop_node(Props.GOLD_BARS, 0.45, -1, layout))
		add_child(stack)
		gold_stacks.append(stack)


func _build_plaza(c: Vector3) -> void:
	var y := CityLayout.CURB
	# Fountain with the golden orb.
	# Rim and water as separate rings, so the two never share a surface.
	_round("basin", "stone", c + Vector3(0, y + 0.3, 0), Vector3(5.0, 0.6, 5.0))
	_round("basin", "water", c + Vector3(0, y + 0.66, 0), Vector3(4.5, 0.04, 4.5), false)
	_round("basin", "stone", c + Vector3(0, y + 1.6, 0), Vector3(0.6, 2.6, 0.6))
	var orb := MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = 0.9
	sphere.height = 1.8
	orb.mesh = sphere
	orb.material_override = _mats["gold"]
	orb.position = c + Vector3(0, y + 3.8, 0)
	add_child(orb)
	# Trees and lamps around the edge.
	for i in 12:
		var a := TAU * i / 12.0
		var pos := c + Vector3(cos(a) * 19.0, y, sin(a) * 19.0)
		if i % 2 == 0:
			_tree(pos, 1.0)
		else:
			_lamp(pos, Basis(Vector3.UP, a + PI * 0.5))


func _build_police(c: Vector3, rng: RandomNumberGenerator) -> void:
	var y := CityLayout.CURB
	var lot := AABB(c + Vector3(-20, y, -20), Vector3(26, 0, 40))
	_box(AABB(lot.position, Vector3(lot.size.x, CityLayout.FLOOR * 1.2, lot.size.z)), "police_wall", "roof")
	_box(AABB(lot.position + Vector3(0.3, CityLayout.FLOOR * 1.2, 0.3), Vector3(lot.size.x - 0.6, CityLayout.FLOOR * 3, lot.size.z - 0.6)),
			"facade_police", "roof")
	_box(AABB(lot.position + Vector3(-0.05, CityLayout.FLOOR * 1.2 - 0.6, -0.05), Vector3(lot.size.x + 0.1, 0.6, lot.size.z + 0.1)),
			"police_blue", "", false)
	_sign("POLICE", Vector3(lot.end.x + 0.15, y + 3.0, c.z), Basis(Vector3.UP, PI * 0.5), 220, Color("dfe8ff"))
	# Car park next to it.
	_box(AABB(c + Vector3(6.5, y, -20), Vector3(13.5, 0.02, 40)), "asphalt", "", false)
	for i in 8:
		_instance("bay_line", "paint", Transform3D(Basis(), c + Vector3(13.5, y + 0.03, -18 + i * 5.0)))
	_multi_mesh["bay_line|paint"] = _box_mesh(Vector3(9, 0.02, 0.15))
	if rng.randf() < 0.5:
		_box(AABB(c + Vector3(16, y, 15), Vector3(2.5, 2.6, 2.5)), "police_blue")  # guard post
	_build_jail()


## A barred cell next to the police station.
func _build_jail() -> void:
	var j := Heist.jail_center()
	const HALF := 3.0
	const H := 3.2
	_box(AABB(j + Vector3(-HALF, 0, -HALF), Vector3(HALF * 2, 0.05, HALF * 2)), "roof_edge", "", false)
	_box(AABB(j + Vector3(-HALF - 0.1, H, -HALF - 0.1), Vector3(HALF * 2 + 0.2, 0.12, HALF * 2 + 0.2)), "metal", "", true, "metal")
	for side in 4:
		var b := Basis(Vector3.UP, side * PI * 0.5)
		var t := -HALF
		while t < HALF:
			_instance("bar", "metal", Transform3D(Basis(), j + b * Vector3(t, H * 0.5, HALF)))
			t += 0.3
		var wall := BoxShape3D.new()
		wall.size = (b * Vector3(HALF * 2 + 0.2, H, 0.2)).abs()
		_add_shape(wall, j + b * Vector3(0, H * 0.5, HALF))
	_sign("JAIL", j + Vector3(0, H + 0.6, HALF + 0.2), Basis(), 120, Color("dfe8ff"))


## The gun store faces the plaza (-z): a shop with a door in the middle, a
## counter across the room and rifles on the wall behind it. An ordinary
## building fills the back of the block.
func _build_gun_store(c: Vector3, rng: RandomNumberGenerator) -> void:
	var y := CityLayout.CURB
	const H := 4.5
	const T := 0.3
	var o := c + Vector3(-12, y, -20)          # front left corner
	_box(AABB(o, Vector3(10, H, T)), "shop", "roof")
	_box(AABB(o + Vector3(14, 0, 0), Vector3(10, H, T)), "shop", "roof")
	_box(AABB(o + Vector3(10, 3.1, 0), Vector3(4, H - 3.1, T)), "shop", "roof")
	_box(AABB(o, Vector3(T, H, 16)), "stone_wall", "roof")
	_box(AABB(o + Vector3(24 - T, 0, 0), Vector3(T, H, 16)), "stone_wall", "roof")
	_box(AABB(o + Vector3(0, 0, 16 - T), Vector3(24, H, T)), "stone_wall", "roof")
	_box(AABB(o + Vector3(0, H, 0), Vector3(24, 0.3, 16)), "roof_edge", "roof", true, "ceiling")
	_box(AABB(o + Vector3(T, 0, T), Vector3(24 - T * 2, 0.02, 16 - T * 2)), "marble", "", false)
	_sign("GUN STORE", c + Vector3(0, y + 3.75, -20.2), Basis(Vector3.UP, PI), 190, Color("ff9a3c"))
	# The counter, with pistols lying on it.
	var counter_z := Shop.counter().z - c.z + 0.9
	_box(AABB(c + Vector3(-6, y, counter_z), Vector3(12, 1.0, 0.8)), "wood")
	for i in 3:
		var p := Props.pistol()
		p.transform = Transform3D(Basis(Vector3.FORWARD, PI * 0.5) * Basis(Vector3.UP, 0.4 + i * 0.3),
				c + Vector3(-1.5 + i * 1.5, y + 1.03, counter_z + 0.4))
		add_child(p)
	# Rifles on the wall behind it.
	for row in 2:
		for i in 4:
			var r := Props.rifle()
			r.transform = Transform3D(Basis(Vector3.UP, -PI * 0.5),
					c + Vector3(-4.5 + i * 3.0, y + 1.9 + row * 0.75, -4 - T - 0.08))
			add_child(r)
	_zone_ring(Shop.counter() + Vector3(0, 0.03, 0), 1.3, Color(0.35, 0.95, 0.45))
	var light := OmniLight3D.new()
	light.position = c + Vector3(0, y + 4.0, -12)
	light.omni_range = 14.0
	light.light_energy = 1.6
	light.light_color = Color(1.0, 0.9, 0.75)
	add_child(light)
	_building(AABB(c + Vector3(-20, y, 2), Vector3(40, 0, 18)), rng.randi_range(4, 8), rng)


func _build_hideout(c: Vector3) -> void:
	var y := CityLayout.CURB
	var shed := AABB(c + Vector3(-14, y, -12), Vector3(28, 9, 24))
	_box(shed, "warehouse", "roof")
	_box(AABB(Vector3(shed.position.x + 9, y, shed.end.z - 0.05), Vector3(10, 6, 0.2)), "shutter", "", false)
	_zone_ring(Heist.hideout_drop() + Vector3(0, 0.03, 0), 3.4, Color(1.0, 0.55, 0.2))
	# Crates in the yard.
	for i in 5:
		var p := c + Vector3(-13 + i * 2.2, y, 15.5)
		_box(AABB(p, Vector3(1.8, 1.4 + (i % 2) * 1.4, 1.8)), "crate")
	# The take: a table of cash and bags of money by the drop.
	var table := c + Vector3(6.0, y, 15.2)
	_box(AABB(table + Vector3(-0.9, 0, -0.5), Vector3(1.8, 0.9, 1.0)), "crate")
	for k in 3:
		_prop(Props.CASH, 0.75, -1, Transform3D(Basis(Vector3.UP, k * 1.3), table + Vector3(-0.45 + k * 0.45, 0.9, -0.05 + (k % 2) * 0.1)))
	for k in 3:
		_prop(Props.MONEY_BAG, 0.6, -1, Transform3D(Basis(Vector3.UP, k * 2.1), table + Vector3(-0.6 + k * 0.6, 0, 1.0 + (k % 2) * 0.25)))


func _build_park(c: Vector3, rng: RandomNumberGenerator) -> void:
	var half := CityLayout.BLOCK * 0.5 - 1.5
	_box(AABB(c + Vector3(-half, CityLayout.CURB, -half), Vector3(half * 2, 0.05, half * 2)), "grass", "", false)
	var avoid := []
	for i in 26:
		var pos := c + Vector3(rng.randf_range(-half + 2, half - 2), CityLayout.CURB, rng.randf_range(-half + 2, half - 2))
		if Vector2(pos.x - c.x, pos.z - c.z).length() < 6.0:
			continue
		_tree(pos, rng.randf_range(0.9, 1.4))
		avoid.append([pos, 0.45])
	# Benches round the open middle.
	for k in 6:
		var a := TAU * k / 6.0
		var seat := Transform3D(Basis(Vector3.UP, -a + PI * 0.5), c + Vector3(cos(a) * 7.5, CityLayout.CURB + 0.05, sin(a) * 7.5))
		_prop(Props.BENCH, 1.9, 0, seat, Vector3(1.4, 0.9, 1.4))
		avoid.append([seat.origin, 1.2])
	if not Net.dedicated:
		var grass := GrassField.new()
		grass.name = "ParkGrass"
		add_child(grass)
		grass.grow(AABB(c + Vector3(-half, CityLayout.CURB + 0.05, -half), Vector3(half * 2, 0, half * 2)), avoid,
				CityLayout.SEED + 7)


# --- Pieces ------------------------------------------------------------------

## A model prop (see Props) placed in the city: drawn together with every
## other copy of it, with a box to bump into when `shape` is given.
func _prop(path: String, size: float, axis: int, xf: Transform3D, shape := Vector3.ZERO) -> void:
	var key := "%s|%s|%d" % [path, size, axis]
	if not _props.has(key):
		_props[key] = []
	_props[key].append(xf)
	if shape != Vector3.ZERO:
		var s := BoxShape3D.new()
		s.size = shape
		_add_shape(s, xf.origin + Vector3(0, shape.y * 0.5, 0))


## Props are drawn in chunks of the city, so far-off chunks can be skipped.
const PROP_CHUNK := 64.0
const PROP_VIEW := 90.0         ## small props fade out beyond this
const TREE_VIEW := 220.0
const TREE_HEIGHT := 7.5        ## a size-1 tree, metres


func _flush_props() -> void:
	for key in _props:
		var parts: PackedStringArray = key.split("|")
		var chunks := {}
		for xf in _props[key]:
			var o: Vector3 = (xf as Transform3D).origin
			var cell := Vector2i(floori(o.x / PROP_CHUNK), floori(o.z / PROP_CHUNK))
			if not chunks.has(cell):
				chunks[cell] = []
			chunks[cell].append(xf)
		for cell in chunks:
			var node: Node3D
			var view := PROP_VIEW
			if parts[0] == "tree":
				node = _multi_node(Props.tree(int(parts[1]), TREE_HEIGHT), chunks[cell])
				node.name = "Trees_%d_%d_%d" % [int(parts[1]), cell.x, cell.y]
				view = TREE_VIEW
			else:
				node = _prop_node(parts[0], float(parts[1]), int(parts[2]), chunks[cell])
				node.name = "Props_%s_%d_%d" % [parts[0].get_file().get_basename(), cell.x, cell.y]
			for mmi in node.get_children():
				(mmi as GeometryInstance3D).visibility_range_end = view
				(mmi as GeometryInstance3D).visibility_range_end_margin = 10.0
			add_child(node)
	_props.clear()


## Copies of a model at `xfs`, one MultiMesh per mesh in it.
func _prop_node(path: String, size: float, axis: int, xfs: Array) -> Node3D:
	return _multi_node(Props.fitted(path, size, axis), xfs)


func _multi_node(model: Node3D, xfs: Array) -> Node3D:
	var out := Node3D.new()
	for mi in model.find_children("*", "MeshInstance3D", true, false):
		var rel := Transform3D()
		var n: Node = mi
		while n != model:
			rel = (n as Node3D).transform * rel
			n = n.get_parent()
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = (mi as MeshInstance3D).mesh
		mm.instance_count = xfs.size()
		for i in xfs.size():
			mm.set_instance_transform(i, (xfs[i] as Transform3D) * rel)
		var mmi := MultiMeshInstance3D.new()
		mmi.multimesh = mm
		mmi.material_override = (mi as MeshInstance3D).material_override
		out.add_child(mmi)
	model.free()
	return out

## A softly glowing circle on the ground marking where an action happens.
func _zone_ring(pos: Vector3, radius: float, color: Color) -> void:
	var disc := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = radius
	cyl.bottom_radius = radius
	cyl.height = 0.02
	cyl.radial_segments = 48
	disc.mesh = cyl
	var m := StandardMaterial3D.new()
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = Color(color, 0.28)
	disc.material_override = m
	disc.position = pos
	disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(disc)


func _sign(text: String, pos: Vector3, facing: Basis, font_size: int, color: Color) -> void:
	var l := Label3D.new()
	l.text = text
	l.font = UiTheme.font_bold
	l.font_size = font_size
	l.pixel_size = 0.01
	l.modulate = color
	l.outline_size = 12
	l.outline_modulate = Color(0, 0, 0, 0.6)
	l.position = pos
	l.basis = facing
	add_child(l)


func _round(mesh_key: String, mat: String, pos: Vector3, size: Vector3, collide: bool = true) -> void:
	var mi := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 1.0
	cyl.bottom_radius = 1.0
	cyl.height = 1.0
	cyl.radial_segments = 32
	mi.mesh = cyl
	mi.material_override = _mats[mat]
	mi.position = pos
	mi.scale = size
	mi.name = mesh_key.capitalize()
	add_child(mi)
	if collide:
		var s := CylinderShape3D.new()
		s.radius = size.x
		s.height = size.y
		_add_shape(s, pos)


func _instance(mesh: String, mat: String, xf: Transform3D) -> void:
	var key := mesh + "|" + mat
	if not _multi.has(key):
		_multi[key] = []
	_multi[key].append(xf)


func _add_shape(shape: Shape3D, pos: Vector3) -> void:
	var cs := CollisionShape3D.new()
	cs.shape = shape
	cs.position = pos
	_body.add_child(cs)
	_shape_count += 1


## Adds a box to the merged mesh of its material (top face can differ).
func _box(b: AABB, mat: String, top_mat: String = "", collide: bool = true, bottom_mat: String = "") -> void:
	if b.size.x <= 0.0 or b.size.y <= 0.0 or b.size.z <= 0.0:
		return
	var p := b.position
	var e := b.end
	var s := b.size
	# Each face: normal, four corners, and (u, v) in metres from the face's
	# bottom-left corner, so windows start cleanly at every building corner.
	_quad(mat, Vector3(0, 0, 1), [Vector3(p.x, p.y, e.z), Vector3(e.x, p.y, e.z), Vector3(e.x, e.y, e.z), Vector3(p.x, e.y, e.z)], s.x, s.y)
	_quad(mat, Vector3(0, 0, -1), [Vector3(e.x, p.y, p.z), Vector3(p.x, p.y, p.z), Vector3(p.x, e.y, p.z), Vector3(e.x, e.y, p.z)], s.x, s.y)
	_quad(mat, Vector3(1, 0, 0), [Vector3(e.x, p.y, e.z), Vector3(e.x, p.y, p.z), Vector3(e.x, e.y, p.z), Vector3(e.x, e.y, e.z)], s.z, s.y)
	_quad(mat, Vector3(-1, 0, 0), [Vector3(p.x, p.y, p.z), Vector3(p.x, p.y, e.z), Vector3(p.x, e.y, e.z), Vector3(p.x, e.y, p.z)], s.z, s.y)
	var top := top_mat if top_mat != "" else mat
	_quad(top, Vector3(0, 1, 0), [Vector3(p.x, e.y, e.z), Vector3(e.x, e.y, e.z), Vector3(e.x, e.y, p.z), Vector3(p.x, e.y, p.z)], s.x, s.z,
			Vector2(p.x, p.z))
	if bottom_mat != "":  # ceilings seen from inside
		_quad(bottom_mat, Vector3(0, -1, 0), [Vector3(p.x, p.y, p.z), Vector3(e.x, p.y, p.z), Vector3(e.x, p.y, e.z), Vector3(p.x, p.y, e.z)], s.x, s.z,
				Vector2(p.x, p.z))
	if collide:
		var shape := BoxShape3D.new()
		shape.size = s
		_add_shape(shape, b.get_center())


## corners go bottom-left, bottom-right, top-right, top-left seen from outside.
func _quad(mat: String, n: Vector3, c: Array, w: float, h: float, uv_origin := Vector2.INF) -> void:
	if not _tools.has(mat):
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		_tools[mat] = st
	var st: SurfaceTool = _tools[mat]
	# v grows downwards in textures: going up the wall from v = 0 walks up
	# the image from its bottom row, so every wall starts on a whole storey.
	var uvs := [Vector2(0, 0), Vector2(w, 0), Vector2(w, -h), Vector2(0, -h)]
	if uv_origin != Vector2.INF:
		# Ground-like faces use world position, so paving lines up across boxes.
		uvs = []
		for p in c:
			uvs.append(Vector2(p.x, p.z))
	# Godot draws clockwise triangles as front faces.
	var order := [0, 2, 1, 0, 3, 2]
	if ((c[1] - c[0]) as Vector3).cross(c[2] - c[0]).dot(n) < 0.0:
		order = [0, 1, 2, 0, 2, 3]
	for i in order:
		st.set_normal(n)
		st.set_uv(uvs[i])
		st.add_vertex(c[i])


func _flush() -> void:
	for mat in _tools:
		var st: SurfaceTool = _tools[mat]
		st.generate_tangents()
		var mi := MeshInstance3D.new()
		mi.name = "City_" + mat
		mi.mesh = st.commit()
		mi.material_override = _mats[mat]
		add_child(mi)
	_tools.clear()

	var meshes := {
		"pole": _cyl_mesh(0.09, 6.4),
		"lamp_head": _box_mesh(Vector3(0.35, 0.18, 1.3)),
		"trunk": _cyl_mesh(0.16, 3.0),
		"canopy": _sphere_mesh(1.9),
		"bar": _cyl_mesh(0.035, 3.2),
	}
	for key in _multi:
		var parts: PackedStringArray = key.split("|")
		var mesh: Mesh = _multi_mesh.get(key, meshes.get(parts[0]))
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = mesh
		mm.instance_count = _multi[key].size()
		for i in mm.instance_count:
			mm.set_instance_transform(i, _multi[key][i])
		var mmi := MultiMeshInstance3D.new()
		mmi.name = "Many_" + parts[0]
		mmi.multimesh = mm
		mmi.material_override = _mats[parts[1]]
		add_child(mmi)
	_multi.clear()


static func _box_mesh(size: Vector3) -> BoxMesh:
	var m := BoxMesh.new()
	m.size = size
	return m


static func _cyl_mesh(r: float, h: float) -> CylinderMesh:
	var m := CylinderMesh.new()
	m.top_radius = r * 0.75
	m.bottom_radius = r
	m.height = h
	m.radial_segments = 8
	m.rings = 1
	return m


static func _sphere_mesh(r: float) -> SphereMesh:
	var m := SphereMesh.new()
	m.radius = r
	m.height = r * 2
	m.radial_segments = 12
	m.rings = 6
	return m


# --- Materials ---------------------------------------------------------------

func _make_materials() -> void:
	var noise := FastNoiseLite.new()
	noise.seed = CityLayout.SEED
	noise.frequency = 0.05
	var grain := noise.get_seamless_image(256, 256)

	_mats["asphalt"] = _mat(Color(0.17, 0.17, 0.18), 0.9, _tint(grain, Color(0.8, 0.8, 0.8), Color(1, 1, 1)), 0.25)
	_mats["sidewalk"] = _mat(Color(0.62, 0.6, 0.57), 0.85, _paving(64, 2), 0.5)
	_mats["plaza"] = _mat(Color(0.7, 0.66, 0.58), 0.7, _paving(64, 3), 0.33)
	_mats["grass"] = _mat(Color(0.25, 0.36, 0.16), 1.0, _tint(grain, Color(0.7, 0.8, 0.6), Color(1.1, 1.05, 0.9)), 0.12)
	_mats["roof"] = _mat(Color(0.24, 0.24, 0.25), 0.95)
	_mats["roof_edge"] = _mat(Color(0.36, 0.35, 0.34), 0.9)
	_mats["paint"] = _mat(Color(0.86, 0.85, 0.8), 0.7)
	_mats["metal"] = _mat(Color(0.12, 0.12, 0.13), 0.4, null, 1.0, 0.7)
	_mats["bark"] = _mat(Color(0.28, 0.2, 0.14), 1.0)
	_mats["leaves"] = _mat(Color(0.22, 0.38, 0.17), 0.9)
	_mats["stone"] = _mat(Color(0.86, 0.82, 0.74), 0.75)
	_mats["stone_wall"] = _mat(Color(0.82, 0.78, 0.7), 0.8, _blocks_texture(), 1.0 / 4.0)
	_mats["glass_dark"] = _mat(Color(0.05, 0.06, 0.08), 0.1, null, 1.0, 0.5)
	_mats["water"] = _mat(Color(0.12, 0.3, 0.36), 0.05, null, 1.0, 0.3)
	_mats["police_blue"] = _mat(Color(0.1, 0.25, 0.7), 0.5)
	_mats["police_wall"] = _windows_mat(Color(0.88, 0.89, 0.9), Color(0.12, 0.16, 0.22), true, 7)
	_mats["warehouse"] = _mat(Color(0.33, 0.35, 0.33), 0.7, _stripes(), 1.0 / 2.0, 0.3)
	_mats["shutter"] = _mat(Color(0.5, 0.36, 0.2), 0.6, _stripes(), 1.0 / 2.0, 0.4)
	_mats["crate"] = _mat(Color(0.55, 0.42, 0.26), 0.9)
	_mats["wood"] = _mat(Color(0.3, 0.17, 0.09), 0.55)
	_mats["marble"] = _mat(Color(0.88, 0.85, 0.8), 0.25, _paving(64, 2), 0.5)
	_mats["ceiling"] = _mat(Color(0.75, 0.7, 0.62), 0.9)
	_mats["vault_wall"] = _mat(Color(0.32, 0.33, 0.35), 0.5, null, 1.0, 0.4)
	_mats["steel"] = _mat(Color(0.55, 0.57, 0.6), 0.3, null, 1.0, 0.9)
	var lamp := _mat(Color(1, 0.92, 0.75), 0.5)
	lamp.emission_enabled = true
	lamp.emission = Color(1.0, 0.82, 0.55)
	lamp.emission_energy_multiplier = 4.0
	_mats["lamp"] = lamp
	var gold := _mat(Color(1.0, 0.77, 0.3), 0.3, null, 1.0, 0.85)
	gold.emission_enabled = true  # stays golden even in a dark vault
	gold.emission = Color(1.0, 0.7, 0.25)
	gold.emission_energy_multiplier = 0.35
	_mats["gold"] = gold

	_mats["shop"] = _windows_mat(Color(0.3, 0.27, 0.25), Color(0.32, 0.36, 0.38), true, 1)
	_mats["facade_0"] = _windows_mat(Color(0.78, 0.72, 0.62), Color(0.13, 0.16, 0.2), false, 2)
	_mats["facade_1"] = _windows_mat(Color(0.55, 0.34, 0.27), Color(0.12, 0.14, 0.17), false, 3)
	_mats["facade_2"] = _windows_mat(Color(0.6, 0.63, 0.66), Color(0.1, 0.17, 0.24), false, 4)
	_mats["facade_3"] = _windows_mat(Color(0.2, 0.24, 0.29), Color(0.14, 0.22, 0.3), false, 5)
	_mats["facade_police"] = _windows_mat(Color(0.9, 0.91, 0.92), Color(0.12, 0.16, 0.22), false, 6)


func _mat(color: Color, rough: float, tex: Texture2D = null, uv_scale: float = 1.0,
		metal: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	m.metallic = metal
	if tex:
		m.albedo_texture = tex
		m.uv1_scale = Vector3(uv_scale, uv_scale, 1)
		m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	return m


## Facade with a grid of windows: 4 across (4 m each) by 4 storeys, some of
## them lit for the evening. `shop` makes one tall row of shop windows.
func _windows_mat(wall: Color, glass: Color, shop: bool, seed_offset: int) -> ShaderMaterial:
	const PX := 32  # pixels per metre
	var cols := 4
	var rows := 1 if shop else 4
	var cell_w := 4 * PX
	var cell_h := int((CityLayout.FLOOR * (1.2 if shop else 1.0)) * PX)
	var w := cols * cell_w
	var h := rows * cell_h
	var albedo := Image.create(w, h, false, Image.FORMAT_RGB8)
	var emit := Image.create(w, h, false, Image.FORMAT_RGB8)
	albedo.fill(wall)
	emit.fill(Color.BLACK)
	var rng := RandomNumberGenerator.new()
	rng.seed = CityLayout.SEED + seed_offset
	var frame := wall.lightened(0.25) if wall.v < 0.5 else wall.darkened(0.25)
	for r in rows:
		for col in cols:
			var x0 := col * cell_w
			var y0 := r * cell_h
			var win: Rect2i
			if shop:
				win = Rect2i(x0 + 8, y0 + int(cell_h * 0.08), cell_w - 16, int(cell_h * 0.72))
			else:
				win = Rect2i(x0 + int(cell_w * 0.2), y0 + int(cell_h * 0.22), int(cell_w * 0.6), int(cell_h * 0.58))
			albedo.fill_rect(win.grow(3), frame)
			albedo.fill_rect(win, glass)
			# Soft sky reflection at the top of the pane.
			albedo.fill_rect(Rect2i(win.position, Vector2i(win.size.x, win.size.y / 4)), glass.lightened(0.18))
			# Mullion.
			albedo.fill_rect(Rect2i(win.position.x + win.size.x / 2 - 1, win.position.y, 3, win.size.y), frame)
			if shop or rng.randf() < 0.32:
				var warm := Color(1.0, 0.78, 0.5) if rng.randf() < 0.75 else Color(0.85, 0.9, 1.0)
				emit.fill_rect(win, warm * (rng.randf_range(0.3, 0.5) if shop else rng.randf_range(0.45, 0.9)))
				emit.fill_rect(Rect2i(win.position.x + win.size.x / 2 - 1, win.position.y, 3, win.size.y), Color.BLACK)
	if shop:
		# Sign band above the shop windows.
		albedo.fill_rect(Rect2i(0, int(cell_h * 0.84), w, int(cell_h * 0.16)), wall.darkened(0.35))
	albedo.generate_mipmaps()
	emit.generate_mipmaps()
	var m := ShaderMaterial.new()
	m.shader = _facade_shader()
	m.set_shader_parameter("albedo_tex", ImageTexture.create_from_image(albedo))
	m.set_shader_parameter("emit_tex", ImageTexture.create_from_image(emit))
	m.set_shader_parameter("uv_scale", Vector2(1.0 / (cols * 4.0), 1.0 / (rows * cell_h / float(PX))))
	return m


static var _facade: Shader

## Facades use a small shader: StandardMaterial3D's emission texture lit the
## whole wall in the Compatibility renderer, not just the windows.
static func _facade_shader() -> Shader:
	if _facade == null:
		_facade = Shader.new()
		_facade.code = """
shader_type spatial;
uniform sampler2D albedo_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D emit_tex : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec2 uv_scale = vec2(1.0);
uniform float emit_energy = 1.6;
void fragment() {
	vec2 uv = UV * uv_scale;
	ALBEDO = texture(albedo_tex, uv).rgb;
	EMISSION = texture(emit_tex, uv).rgb * emit_energy;
	ROUGHNESS = 0.6;
	SPECULAR = 0.6;
}
"""
	return _facade


## Square paving slabs with dark joints; `tiles` slabs per texture.
static func _paving(px: int, tiles: int) -> ImageTexture:
	var size := px * tiles
	var img := Image.create(size, size, false, Image.FORMAT_RGB8)
	var rng := RandomNumberGenerator.new()
	rng.seed = CityLayout.SEED + 11
	for tx in tiles:
		for ty in tiles:
			var v := rng.randf_range(0.88, 1.0)
			img.fill_rect(Rect2i(tx * px, ty * px, px, px), Color(v, v, v))
			img.fill_rect(Rect2i(tx * px, ty * px, px, 2), Color(0.7, 0.7, 0.7))
			img.fill_rect(Rect2i(tx * px, ty * px, 2, px), Color(0.7, 0.7, 0.7))
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)


## Large stone blocks for the bank walls (one texture = 4 m).
static func _blocks_texture() -> ImageTexture:
	var img := Image.create(256, 256, false, Image.FORMAT_RGB8)
	img.fill(Color(1, 1, 1))
	for row in 8:
		var y := row * 32
		img.fill_rect(Rect2i(0, y, 256, 2), Color(0.7, 0.7, 0.7))
		var shift := 0 if row % 2 == 0 else 64
		for k in 3:
			img.fill_rect(Rect2i((shift + k * 128) % 256, y, 2, 32), Color(0.7, 0.7, 0.7))
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)


## Corrugated metal (one texture = 2 m).
static func _stripes() -> ImageTexture:
	var img := Image.create(64, 64, false, Image.FORMAT_RGB8)
	for x in 64:
		var v := 0.75 + 0.25 * cos(x / 64.0 * TAU * 8.0)
		img.fill_rect(Rect2i(x, 0, 1, 64), Color(v, v, v))
	img.generate_mipmaps()
	return ImageTexture.create_from_image(img)


static func _tint(img: Image, dark: Color, light: Color) -> ImageTexture:
	var out := Image.create(img.get_width(), img.get_height(), false, Image.FORMAT_RGB8)
	for y in img.get_height():
		for x in img.get_width():
			out.set_pixel(x, y, dark.lerp(light, img.get_pixel(x, y).r))
	out.generate_mipmaps()
	return ImageTexture.create_from_image(out)
