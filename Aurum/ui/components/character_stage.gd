class_name CharacterStage
extends SubViewportContainer
## 3D preview of the player's character on a glowing pedestal.
## Drag to turn it. The figure is a placeholder until the real model exists.

var _pivot: Node3D
var _figure: Node3D
var _time: float = 0.0
var _spin: float = 0.5
var _dragging: bool = false


func _ready() -> void:
	stretch = true
	mouse_filter = Control.MOUSE_FILTER_STOP

	var vp := SubViewport.new()
	vp.own_world_3d = true
	vp.transparent_bg = true
	vp.msaa_3d = Viewport.MSAA_4X
	add_child(vp)

	var env := Environment.new()
	env.background_mode = Environment.BG_CLEAR_COLOR
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.42, 0.38, 0.55)
	env.ambient_light_energy = 1.1
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true
	env.glow_intensity = 0.6
	var we := WorldEnvironment.new()
	we.environment = env
	vp.add_child(we)

	var cam := Camera3D.new()
	cam.fov = 34.0
	cam.position = Vector3(0, 1.45, 5.2)
	cam.rotation_degrees = Vector3(-7, 0, 0)
	vp.add_child(cam)

	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-38, 30, 0)
	key.light_energy = 1.5
	key.light_color = Color(1.0, 0.95, 0.88)
	vp.add_child(key)

	var rim := OmniLight3D.new()
	rim.position = Vector3(0, 2.2, -1.6)
	rim.light_color = UiTheme.GOLD
	rim.light_energy = 3.0
	rim.omni_range = 5.0
	vp.add_child(rim)

	_pivot = Node3D.new()
	vp.add_child(_pivot)

	var pedestal_mat := _metal(Color("1d1a28"), 0.6, 0.35)
	_mesh(_pivot, _cylinder(1.15, 1.25, 0.22), pedestal_mat, Vector3(0, 0.11, 0))
	var ring := TorusMesh.new()
	ring.inner_radius = 1.16
	ring.outer_radius = 1.24
	var glow := _metal(UiTheme.GOLD, 0.8, 0.3)
	glow.emission_enabled = true
	glow.emission = UiTheme.GOLD
	glow.emission_energy_multiplier = 1.6
	_mesh(_pivot, ring, glow, Vector3(0, 0.22, 0))

	_figure = Node3D.new()
	_pivot.add_child(_figure)
	var gold := _metal(UiTheme.GOLD, 0.55, 0.32)
	gold.emission_enabled = true
	gold.emission = UiTheme.GOLD_DARK
	gold.emission_energy_multiplier = 0.25
	var body := CapsuleMesh.new()
	body.radius = 0.36
	body.height = 1.4
	_mesh(_figure, body, gold, Vector3(0, 0.95, 0))
	var head := SphereMesh.new()
	head.radius = 0.27
	head.height = 0.54
	_mesh(_figure, head, gold, Vector3(0, 1.92, 0))
	var visor := BoxMesh.new()
	visor.size = Vector3(0.38, 0.12, 0.16)
	_mesh(_figure, visor, _metal(Color("101018"), 0.2, 0.1), Vector3(0, 1.95, 0.2))
	var bag := BoxMesh.new()
	bag.size = Vector3(0.5, 0.55, 0.26)
	_mesh(_figure, bag, _metal(Color("3a2a18"), 0.1, 0.7), Vector3(0, 1.1, -0.38))


func _process(delta: float) -> void:
	_time += delta
	if not _dragging:
		_pivot.rotation.y += delta * _spin
	_figure.position.y = 0.04 + sin(_time * 1.8) * 0.04


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		_dragging = event.pressed
	elif event is InputEventScreenTouch:
		_dragging = event.pressed
	elif event is InputEventMouseMotion and _dragging:
		_pivot.rotation.y += event.relative.x * 0.01
	elif event is InputEventScreenDrag:
		_pivot.rotation.y += event.relative.x * 0.01


func _mesh(parent: Node3D, mesh: Mesh, mat: Material, pos: Vector3) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	parent.add_child(mi)
	return mi


static func _cylinder(top: float, bottom: float, height: float) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.top_radius = top
	c.bottom_radius = bottom
	c.height = height
	return c


static func _metal(color: Color, metallic: float, roughness: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = roughness
	return m
