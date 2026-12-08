class_name CityCar
extends CharacterBody3D
## A car in the city. The player driving it moves it here with simple arcade
## physics (it slides along walls and rolls over kerbs) and sends where it is;
## everyone else's car glides to where the server says it is.

const CLEARANCE := 0.2         ## the body floats this high: kerbs pass under it
const BRAKE := 24.0            ## m/s^2
const COAST := 3.5             ## m/s^2 with no pedal
const REVERSE_TOP := 9.0
const WHEELBASE := 2.7
const MAX_STEER := 0.6         ## radians at a standstill...
const FAST_STEER := 0.13       ## ...and at top speed
const STEER_RATE := 3.0
const SMOOTHING := 10.0
const SNAP_DISTANCE := 10.0

var car_id: int = -1
var kind: String = "sedan"
var spec: Dictionary
var driving_local := false     ## we are the driver: simulate and send

## Set by the city each frame while we drive.
var throttle: float = 0.0      ## -1 (reverse/brake) .. 1
var steer_input: float = 0.0   ## -1 left .. 1 right
var handbrake := false

var speed: float = 0.0         ## m/s along the car, negative in reverse
var steer: float = 0.0         ## front wheel angle, radians (positive = right)
var length: float = 4.5
var width: float = 1.8
var height: float = 1.4

var _gravity: float = ProjectSettings.get_setting("physics/3d/default_gravity", 9.8)
var _fall: float = 0.0
var _wheels: Array = []        ## [{node, base: Basis, spin_axis, steer_axis, front, radius}]
var _spin: float = 0.0
var _siren: Array[OmniLight3D] = []
var _siren_time: float = 0.0
var _model: Node3D


func setup(id: int, state: Dictionary) -> void:
	car_id = id
	kind = state.kind
	spec = Vehicles.KINDS[kind]
	name = "Car_%d" % id
	collision_layer = 4
	collision_mask = 1 | 2 | 4
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	wall_min_slide_angle = 0.0
	_build_model()
	position = state.pos
	rotation.y = state.yaw


## Load the model and turn it to face +z (how the game measures yaw), centred
## on the ground, with its wheels ready to roll and steer.
func _build_model() -> void:
	var scene := load("res://assets/vehicles/%s.glb" % spec.model) as PackedScene
	var inst := scene.instantiate() as Node3D
	var box := AABB()
	var first := true
	for mi in inst.find_children("*", "MeshInstance3D", true, false):
		var m := mi as MeshInstance3D
		var a: AABB = _to_root(m, inst) * m.get_aabb()
		box = a if first else box.merge(a)
		first = false
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	length = box.size.x
	width = box.size.z
	height = box.size.y
	_model = Node3D.new()
	_model.name = "Body"
	_model.rotation.y = -PI * 0.5           # the models point along +x
	add_child(_model)
	_model.add_child(inst)
	inst.position = -Vector3(box.get_center().x, box.position.y, box.get_center().z)

	for n in inst.find_children("*Wheel*", "Node3D", true, false):
		var w := n as Node3D
		var corner := w.name.right(3)
		if w is MeshInstance3D or not corner in ["_FL", "_FR", "_RL", "_RR"]:
			continue
		var parent_to_root := _to_root(w.get_parent() as Node3D, inst)
		var inv := parent_to_root.basis.inverse()
		_wheels.append({
			"node": w, "base": w.transform.basis,
			"spin_axis": (inv * Vector3(0, 0, 1)).normalized(),
			"steer_axis": (inv * Vector3.UP).normalized(),
			"front": corner.begins_with("_F"),
			"radius": maxf((_to_root(w, inst).origin.y - box.position.y), 0.2),
		})

	var shape := BoxShape3D.new()
	var body_h := maxf(height - CLEARANCE - 0.25, 0.8)
	shape.size = Vector3(width * 0.94, body_h, length * 0.96)
	var cs := CollisionShape3D.new()
	cs.shape = shape
	cs.position.y = CLEARANCE + body_h * 0.5
	add_child(cs)

	if kind == "police":
		for i in 2:
			var l := OmniLight3D.new()
			l.light_color = Color(1.0, 0.15, 0.1) if i == 0 else Color(0.2, 0.35, 1.0)
			l.omni_range = 9.0
			l.light_energy = 0.0
			l.position = Vector3(0.45 * (1 if i == 0 else -1), height + 0.15, -0.2)
			add_child(l)
			_siren.append(l)


static func _to_root(n: Node3D, root: Node3D) -> Transform3D:
	var xf := Transform3D()
	var cur: Node = n
	while cur != null and cur != root:
		if cur is Node3D:
			xf = (cur as Node3D).transform * xf
		cur = cur.get_parent()
	return xf


func forward() -> Vector3:
	return Vector3(sin(rotation.y), 0, cos(rotation.y))


func top_speed() -> float:
	return spec.top


func _physics_process(delta: float) -> void:
	if driving_local:
		_drive(delta)
	else:
		_follow_network(delta)
	_animate(delta)


func _drive(delta: float) -> void:
	var top: float = spec.top
	var accel: float = spec.accel
	if handbrake:
		speed = move_toward(speed, 0.0, BRAKE * delta)
	elif throttle > 0.05:
		if speed < -0.5:
			speed = move_toward(speed, 0.0, BRAKE * delta)
		else:
			# Pulls hard from a standstill, gently near top speed.
			var push := accel * (1.0 - 0.6 * clampf(speed / top, 0.0, 1.0))
			speed = move_toward(speed, top * throttle, push * delta)
	elif throttle < -0.05:
		if speed > 0.5:
			speed = move_toward(speed, 0.0, BRAKE * delta)
		else:
			speed = move_toward(speed, REVERSE_TOP * throttle, accel * 0.6 * delta)
	else:
		speed = move_toward(speed, 0.0, COAST * delta)

	var reach := lerpf(MAX_STEER, FAST_STEER, clampf(absf(speed) / top, 0.0, 1.0))
	steer = move_toward(steer, steer_input * reach, STEER_RATE * delta)
	# Bicycle model: turning right makes the yaw go down (see forward()).
	rotation.y = wrapf(rotation.y - speed * tan(steer) / WHEELBASE * float(spec.grip) * delta, -PI, PI)

	var fwd := forward()
	velocity = fwd * speed
	move_and_slide()
	if get_slide_collision_count() > 0:
		# Hit something: keep only the speed that still goes our way.
		speed = clampf(velocity.dot(fwd), -REVERSE_TOP, top)
	_settle(delta)

	if position.y < -20.0 or not position.is_finite():
		position = Vector3(position.x, 1.0, position.z) if position.is_finite() else Vector3.ZERO
		speed = 0.0
	Net.update_local_car(car_id, position, rotation.y, speed, steer, delta)


## Sit on the highest ground under the front and back axles; fall when
## driving off something.
func _settle(delta: float) -> void:
	var space := get_world_3d().direct_space_state
	var ground := -INF
	for along in [-0.32, 0.0, 0.32]:
		var p := position + forward() * length * float(along)
		var q := PhysicsRayQueryParameters3D.create(p + Vector3.UP * 0.6, p + Vector3.DOWN * 3.0, 1)
		var hit := space.intersect_ray(q)
		if not hit.is_empty():
			ground = maxf(ground, (hit.position as Vector3).y)
	if ground == -INF:
		_fall += _gravity * delta
		position.y -= _fall * delta
		return
	if position.y > ground + 0.02:
		_fall += _gravity * delta
		position.y = maxf(ground, position.y - _fall * delta)
	else:
		_fall = 0.0
		position.y = lerpf(position.y, ground, 1.0 - exp(-25.0 * delta))


func _follow_network(delta: float) -> void:
	if car_id < 0 or car_id >= Game.cars.size():
		return
	var c: Dictionary = Game.cars[car_id]
	var target: Vector3 = c.pos
	if position.distance_to(target) > SNAP_DISTANCE:
		position = target
		rotation.y = c.yaw
	else:
		var w := 1.0 - exp(-SMOOTHING * delta)
		position = position.lerp(target, w)
		rotation.y = lerp_angle(rotation.y, c.yaw, w)
	speed = c.speed
	steer = c.steer


func _animate(delta: float) -> void:
	_spin = wrapf(_spin + speed * delta, -1000.0, 1000.0)
	for w in _wheels:
		var r: float = w.radius
		var b: Basis = Basis(w.spin_axis, -_spin / r) * w.base
		if w.front:
			b = Basis(w.steer_axis, -steer) * b
		(w.node as Node3D).transform.basis = b
	# Flashing lights while a cop drives it.
	if not _siren.is_empty():
		var on := car_id >= 0 and car_id < Game.cars.size() and int(Game.cars[car_id].driver) != 0
		_siren_time += delta
		var phase := fmod(_siren_time * 3.0, 1.0) < 0.5
		_siren[0].light_energy = 3.0 if on and phase else 0.0
		_siren[1].light_energy = 3.0 if on and not phase else 0.0


## Speed for the dashboard.
func kmh() -> int:
	return int(round(absf(speed) * 3.6))
