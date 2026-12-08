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

var target: Node3D
var yaw: float = 0.0              ## the direction the camera looks
var pitch: float = deg_to_rad(-12)

var camera: Camera3D
var _arm: SpringArm3D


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
	target = node
	_arm.add_excluded_object(node.get_rid())
	yaw = node.get("_facing") if node.get("_facing") != null else 0.0
	_place(1.0)


## Turn by a screen-space drag (pixels).
func look(delta_px: Vector2, sens: float) -> void:
	yaw -= delta_px.x * sens
	pitch = clampf(pitch - delta_px.y * sens, MIN_PITCH, MAX_PITCH)


func _process(delta: float) -> void:
	if Input.get_connected_joypads().size() > 0:
		var stick := Vector2(Input.get_joy_axis(0, JOY_AXIS_RIGHT_X), Input.get_joy_axis(0, JOY_AXIS_RIGHT_Y))
		if stick.length() > 0.15:
			yaw -= stick.x * PAD_SPEED * delta
			pitch = clampf(pitch - stick.y * PAD_SPEED * delta, MIN_PITCH, MAX_PITCH)
	_place(1.0 - exp(-18.0 * delta))


func _place(weight: float) -> void:
	if target == null:
		return
	global_position = global_position.lerp(target.global_position + Vector3(0, HEIGHT, 0), weight)
	rotation = Vector3(pitch, yaw + PI, 0)
