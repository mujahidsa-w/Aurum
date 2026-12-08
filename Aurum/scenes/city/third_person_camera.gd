class_name ThirdPersonCamera
extends Node3D
## Over-the-shoulder camera that follows a player. Turn it with the mouse,
## the right half of a touch screen, or the right stick. Pulls in when a wall
## gets between it and the player.

const HEIGHT := 1.55
const SHOULDER := 0.45
const DISTANCE := 3.4
const MIN_PITCH := deg_to_rad(-60)
const MAX_PITCH := deg_to_rad(25)
const MOUSE_SENS := 0.0028
const TOUCH_SENS := 0.006
const PAD_SPEED := 2.6            ## radians per second at full stick
## Behind a car: higher, further, centred, and swinging round behind it.
const CAR_HEIGHT := 2.3
const CAR_DISTANCE := 7.2
const CAR_PITCH := deg_to_rad(-10)
const CAR_SETTLE := 1.2           ## seconds after the player turns it by hand

var target: Node3D
var yaw: float = 0.0              ## the direction the camera looks
var pitch: float = deg_to_rad(-12)

var camera: Camera3D
var _arm: SpringArm3D
var _car: CityCar
var _height: float = HEIGHT
var _last_look: int = -100000


func _ready() -> void:
	_arm = SpringArm3D.new()
	_arm.spring_length = DISTANCE
	_arm.margin = 0.2
	_arm.collision_mask = 1
	var probe := SphereShape3D.new()
	probe.radius = 0.25
	_arm.shape = probe
	_arm.position = Vector3(SHOULDER, 0, 0)
	add_child(_arm)
	camera = Camera3D.new()
	camera.fov = 62.0
	camera.far = 900.0
	_arm.add_child(camera)
	camera.current = true


func follow(node: CollisionObject3D) -> void:
	var first := target == null
	target = node
	_car = node as CityCar
	_arm.add_excluded_object(node.get_rid())
	if _car:
		yaw = _car.rotation.y
		pitch = CAR_PITCH
	else:
		yaw = node.get("_facing") if node.get("_facing") != null else 0.0
	var t := create_tween().set_parallel().set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
	t.tween_property(_arm, "spring_length", CAR_DISTANCE if _car else DISTANCE, 0.5)
	t.tween_property(_arm, "position:x", 0.0 if _car else SHOULDER, 0.5)
	t.tween_property(self, "_height", CAR_HEIGHT if _car else HEIGHT, 0.5)
	if first:
		_place(1.0)


## Turn by a screen-space drag (pixels).
func look(delta_px: Vector2, sens: float) -> void:
	yaw -= delta_px.x * sens
	pitch = clampf(pitch - delta_px.y * sens, MIN_PITCH, MAX_PITCH)
	_last_look = Time.get_ticks_msec()


func _process(delta: float) -> void:
	if Input.get_connected_joypads().size() > 0:
		var stick := Vector2(Input.get_joy_axis(0, JOY_AXIS_RIGHT_X), Input.get_joy_axis(0, JOY_AXIS_RIGHT_Y))
		if stick.length() > 0.15:
			yaw -= stick.x * PAD_SPEED * delta
			pitch = clampf(pitch - stick.y * PAD_SPEED * delta, MIN_PITCH, MAX_PITCH)
			_last_look = Time.get_ticks_msec()
	# Driving: drift back behind the car (facing backwards when reversing).
	if _car and is_instance_valid(_car) and absf(_car.speed) > 1.5 \
			and Time.get_ticks_msec() - _last_look > CAR_SETTLE * 1000:
		var behind := _car.rotation.y + (PI if _car.speed < -1.5 else 0.0)
		var w := 1.0 - exp(-2.2 * delta)
		yaw = lerp_angle(yaw, behind, w)
		pitch = lerpf(pitch, CAR_PITCH, w)
	_place(1.0 - exp(-18.0 * delta))


func _place(weight: float) -> void:
	if target == null:
		return
	global_position = global_position.lerp(target.global_position + Vector3(0, _height, 0), weight)
	rotation = Vector3(pitch, yaw + PI, 0)
