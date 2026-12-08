class_name CharacterStage
extends SubViewportContainer
## 3D preview of the player's character on a lit pedestal. Drag to turn it.

var look: Dictionary = Characters.DEFAULT
var human: HumanModel
var _pivot: Node3D
var _cam: Camera3D
var _spin: float = 0.25
var _dragging: bool = false
var _idle_time: float = 0.0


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
	env.ambient_light_color = Color(0.62, 0.6, 0.68)
	env.ambient_light_energy = 0.55
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true
	env.glow_intensity = 0.4
	var we := WorldEnvironment.new()
	we.environment = env
	vp.add_child(we)

	_cam = Camera3D.new()
	_cam.fov = 30.0
	_cam.position = Vector3(0, 0.95, 4.9)
	vp.add_child(_cam)

	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-32, 28, 0)
	key.light_energy = 1.25
	key.light_color = Color(1.0, 0.96, 0.9)
	key.shadow_enabled = true
	vp.add_child(key)
	var fill := DirectionalLight3D.new()
	fill.rotation_degrees = Vector3(-15, -60, 0)
	fill.light_energy = 0.35
	fill.light_color = Color(0.75, 0.8, 1.0)
	vp.add_child(fill)
	var rim := OmniLight3D.new()
	# Soft warm back light: separates the person from the dark background
	# without tinting skin (a saturated gold rim looked like paint on scans).
	rim.position = Vector3(0, 2.4, -2.2)
	rim.light_color = Color(1.0, 0.9, 0.75)
	rim.light_energy = 0.9
	rim.omni_range = 5.0
	vp.add_child(rim)

	_pivot = Node3D.new()
	vp.add_child(_pivot)

	var pedestal := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.75
	cyl.bottom_radius = 0.8
	cyl.height = 0.08
	pedestal.mesh = cyl
	pedestal.position.y = -0.04
	var pmat := StandardMaterial3D.new()
	pmat.albedo_color = Color("1d1a28")
	pmat.metallic = 0.5
	pmat.roughness = 0.4
	pedestal.material_override = pmat
	_pivot.add_child(pedestal)
	var ring := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.76
	torus.outer_radius = 0.8
	ring.mesh = torus
	var gmat := StandardMaterial3D.new()
	gmat.albedo_color = UiTheme.GOLD
	gmat.emission_enabled = true
	gmat.emission = UiTheme.GOLD
	gmat.emission_energy_multiplier = 1.4
	ring.material_override = gmat
	_pivot.add_child(ring)

	human = HumanModel.new()
	human.name = "Human"
	_pivot.add_child(human)
	human.apply_look(look)


## Shows a new appearance. Changing only the height keeps the same model.
func show_look(new_look: Dictionary) -> void:
	look = Characters.sanitize(new_look)
	if human:
		human.apply_look(look)


func play(anim: String) -> void:
	if human:
		human.play(anim)


func _process(delta: float) -> void:
	if _dragging:
		_idle_time = 0.0
		return
	_idle_time += delta
	if _idle_time > 4.0:
		_pivot.rotation.y += delta * _spin


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		_dragging = event.pressed
	elif event is InputEventScreenTouch:
		_dragging = event.pressed
	elif event is InputEventMouseMotion and _dragging:
		_pivot.rotation.y += event.relative.x * 0.01
	elif event is InputEventScreenDrag:
		_pivot.rotation.y += event.relative.x * 0.01
