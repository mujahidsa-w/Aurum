class_name RunnerModel
extends Node3D
## Builds a runner's 3D figure from its data in Runners.LIST.
## Stand-in art: swap the inside of build() for an imported model later.

var runner_id: String = ""


func build(id: String) -> void:
	for c in get_children():
		c.queue_free()
	runner_id = id
	var r := Runners.get_runner(id)
	var s: float = r.scale
	scale = Vector3(s, s, s)

	var body := _mat(r.body, r.metallic, 0.32)
	body.emission_enabled = true
	body.emission = Color(r.body).darkened(0.5)
	body.emission_energy_multiplier = 0.25
	var accent := _mat(r.accent, 0.2, 0.5)
	var visor := _mat(r.visor, 0.3, 0.1)
	visor.emission_enabled = true
	visor.emission = r.visor
	visor.emission_energy_multiplier = 0.6 if r.rarity >= 2 else 0.15

	var torso := CapsuleMesh.new()
	torso.radius = 0.36
	torso.height = 1.4
	_add(torso, body, Vector3(0, 0.95, 0))
	var head := SphereMesh.new()
	head.radius = 0.27
	head.height = 0.54
	_add(head, body, Vector3(0, 1.92, 0))
	var v := BoxMesh.new()
	v.size = Vector3(0.38, 0.12, 0.16)
	_add(v, visor, Vector3(0, 1.95, 0.2))

	# Loot bag grows with the carry stat.
	var bag_size := 0.32 + 0.06 * float(r.carry)
	var bag := BoxMesh.new()
	bag.size = Vector3(bag_size, bag_size * 1.1, 0.26)
	_add(bag, accent, Vector3(0, 1.1, -0.36 - bag_size * 0.15))

	match str(r.accessory):
		"hood":
			var hood := SphereMesh.new()
			hood.radius = 0.31
			hood.height = 0.5
			_add(hood, accent, Vector3(0, 1.97, -0.06))
		"cap":
			var top := CylinderMesh.new()
			top.top_radius = 0.24
			top.bottom_radius = 0.28
			top.height = 0.14
			_add(top, accent, Vector3(0, 2.13, 0))
			var brim := BoxMesh.new()
			brim.size = Vector3(0.36, 0.03, 0.26)
			_add(brim, accent, Vector3(0, 2.07, 0.28))
		"helmet":
			var dome := SphereMesh.new()
			dome.radius = 0.31
			dome.height = 0.4
			dome.is_hemisphere = true
			_add(dome, accent, Vector3(0, 1.98, 0))
		"antenna":
			var rod := CylinderMesh.new()
			rod.top_radius = 0.015
			rod.bottom_radius = 0.025
			rod.height = 0.36
			_add(rod, accent, Vector3(0, 2.32, 0))
			var tip := SphereMesh.new()
			tip.radius = 0.06
			tip.height = 0.12
			var glow := _mat(r.visor, 0.0, 0.3)
			glow.emission_enabled = true
			glow.emission = r.visor
			glow.emission_energy_multiplier = 2.0
			_add(tip, glow, Vector3(0, 2.52, 0))
		"crown":
			var crown_mat := _mat(r.accent, 1.0, 0.2)
			crown_mat.emission_enabled = true
			crown_mat.emission = r.accent
			crown_mat.emission_energy_multiplier = 0.5
			var band := CylinderMesh.new()
			band.top_radius = 0.22
			band.bottom_radius = 0.2
			band.height = 0.1
			_add(band, crown_mat, Vector3(0, 2.18, 0))
			for i in 5:
				var spike := CylinderMesh.new()
				spike.top_radius = 0.0
				spike.bottom_radius = 0.05
				spike.height = 0.14
				var a := TAU * i / 5.0
				_add(spike, crown_mat, Vector3(cos(a) * 0.19, 2.3, sin(a) * 0.19))


func _add(mesh: Mesh, mat: Material, pos: Vector3) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	add_child(mi)


static func _mat(color: Color, metallic: float, roughness: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = roughness
	return m
