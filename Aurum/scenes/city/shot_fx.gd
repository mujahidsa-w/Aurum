class_name ShotFx
## What a gunshot looks and sounds like: a muzzle flash, a fading tracer,
## a puff where it lands, and a bang made in code (no sound files).

const SOUND_RATE := 22050

static var _bang: AudioStreamWAV
static var _tracer_mat: StandardMaterial3D
static var _puff_mat: StandardMaterial3D


## Show one shot from `from` to `to` (world positions) under `parent`.
static func show(parent: Node, from: Vector3, to: Vector3, hit_person: bool, loud: bool) -> void:
	if parent == null or not parent.is_inside_tree():
		return
	_tracer(parent, from, to)
	_flash(parent, from)
	_puff(parent, to, Color(0.75, 0.08, 0.06) if hit_person else Color(0.7, 0.66, 0.6))
	var sound := AudioStreamPlayer3D.new()
	sound.stream = bang()
	sound.unit_size = 14.0 if loud else 8.0
	sound.max_db = 3.0
	sound.pitch_scale = randf_range(0.93, 1.07)
	sound.bus = "Master"
	parent.add_child(sound)
	sound.global_position = from
	sound.play()
	sound.finished.connect(sound.queue_free)


static func _tracer(parent: Node, from: Vector3, to: Vector3) -> void:
	var length := from.distance_to(to)
	if length < 0.3:
		return
	if _tracer_mat == null:
		_tracer_mat = StandardMaterial3D.new()
		_tracer_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_tracer_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		_tracer_mat.albedo_color = Color(1.0, 0.85, 0.5, 0.8)
		_tracer_mat.emission_enabled = true
		_tracer_mat.emission = Color(1.0, 0.75, 0.35)
		_tracer_mat.emission_energy_multiplier = 3.0
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.013
	mesh.bottom_radius = 0.013
	mesh.height = length
	mesh.radial_segments = 4
	mesh.rings = 1
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = _tracer_mat.duplicate()
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	var dir := (to - from) / length
	var side := Vector3.UP if absf(dir.dot(Vector3.UP)) < 0.95 else Vector3.RIGHT
	var basis := Basis.looking_at(dir, side) * Basis(Vector3.RIGHT, PI * 0.5)
	mi.global_transform = Transform3D(basis, (from + to) * 0.5)
	var t := mi.create_tween()
	t.tween_property(mi.material_override, "albedo_color:a", 0.0, 0.09)
	t.tween_callback(mi.queue_free)


static func _flash(parent: Node, at: Vector3) -> void:
	var light := OmniLight3D.new()
	light.light_color = Color(1.0, 0.75, 0.4)
	light.light_energy = 3.0
	light.omni_range = 4.0
	parent.add_child(light)
	light.global_position = at
	var t := light.create_tween()
	t.tween_property(light, "light_energy", 0.0, 0.06)
	t.tween_callback(light.queue_free)


static func _puff(parent: Node, at: Vector3, color: Color) -> void:
	if _puff_mat == null:
		_puff_mat = StandardMaterial3D.new()
		_puff_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_puff_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		_puff_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	var mesh := SphereMesh.new()
	mesh.radius = 0.06
	mesh.height = 0.12
	mesh.radial_segments = 8
	mesh.rings = 4
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	var mat: StandardMaterial3D = _puff_mat.duplicate()
	mat.albedo_color = color
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(mi)
	mi.global_position = at
	var t := mi.create_tween().set_parallel()
	t.tween_property(mi, "scale", Vector3.ONE * 3.0, 0.35)
	t.tween_property(mat, "albedo_color:a", 0.0, 0.35)
	t.chain().tween_callback(mi.queue_free)


## A short sharp crack with a little echo, made once.
static func bang() -> AudioStreamWAV:
	if _bang:
		return _bang
	var n := int(SOUND_RATE * 0.45)
	var data := PackedByteArray()
	data.resize(n * 2)
	var rng := RandomNumberGenerator.new()
	rng.seed = 7
	var low := 0.0
	for i in n:
		var t := float(i) / SOUND_RATE
		var noise := rng.randf_range(-1.0, 1.0)
		low = lerpf(low, noise, 0.18)       # rumble under the crack
		var crack := noise * exp(-t * 60.0)
		var body := low * 2.2 * exp(-t * 14.0)
		var thump := sin(TAU * 70.0 * t) * exp(-t * 25.0) * 0.6
		var echo := 0.0
		if t > 0.11:
			echo = low * 0.6 * exp(-(t - 0.11) * 18.0)
		var v := clampf((crack + body + thump + echo) * 0.8, -1.0, 1.0)
		data.encode_s16(i * 2, int(v * 32000.0))
	_bang = AudioStreamWAV.new()
	_bang.format = AudioStreamWAV.FORMAT_16_BITS
	_bang.mix_rate = SOUND_RATE
	_bang.data = data
	return _bang
