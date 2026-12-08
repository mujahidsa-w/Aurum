class_name CityPlayer
extends CharacterBody3D
## A person in the city. Our own player reads the controls and moves with
## physics; everyone else's glides smoothly to where the server says they are.

const WALK_SPEED := 1.9
const RUN_SPEED := 5.2
const JUMP_SPEED := 4.4
const ACCEL := 12.0
const TURN_SPEED := 10.0
## The walk animation matches WALK_SPEED at 1x; faster playback looks like a run.
const RUN_ANIM_SPEED := 1.85
const STEP_HEIGHT := 0.3           ## curbs and stairs up to this are walked up
const SMOOTHING := 12.0            ## how fast remote players catch up
const SNAP_DISTANCE := 6.0         ## further than this: just jump there

var peer_id: int = 0
var is_local: bool = false
var model: HumanModel
var anim_state: int = Net.Anim.IDLE

## Filled by the city each frame for our own player.
var move_input := Vector2.ZERO     ## x right, y forward, length 0..1
var sprint := false
var jump_requested := false
var dancing := false
var camera_yaw: float = 0.0
## Driving: the body is hidden and rides along with the car.
var in_car := false
var car_node: CityCar

var _gravity: float = ProjectSettings.get_setting("physics/3d/default_gravity", 9.8)
var _tag: Label3D
var _facing: float = 0.0
var _bubble: Label3D
var _bubble_left: float = 0.0


func setup(id: int, info: Dictionary, local: bool) -> void:
	peer_id = id
	is_local = local
	name = "Player_%d" % id

	var height: float = info.look.height
	var shape := CapsuleShape3D.new()
	shape.radius = 0.3
	shape.height = 1.75 * height
	var cs := CollisionShape3D.new()
	cs.shape = shape
	cs.position.y = shape.height * 0.5
	add_child(cs)
	# Our player bumps into others; others never push us around.
	collision_layer = 2
	collision_mask = 1 | 2 if local else 0

	model = HumanModel.new()
	model.name = "Human"
	add_child(model)
	model.apply_look(info.look)

	_tag = Label3D.new()
	_tag.text = info.name
	_tag.font = UiTheme.font_bold
	_tag.font_size = 44
	_tag.pixel_size = 0.005
	_tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_tag.no_depth_test = false
	_tag.modulate = UiTheme.GOLD if local else Color(1, 1, 1, 0.95)
	_tag.outline_size = 10
	_tag.outline_modulate = Color(0, 0, 0, 0.7)
	_tag.position.y = 1.75 * height + 0.3
	_tag.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM  # extra lines grow upwards
	_tag.visible = not local
	add_child(_tag)
	refresh_role(info)

	position = info.pos
	_facing = info.yaw
	model.rotation.y = _facing
	floor_snap_length = 0.3
	floor_max_angle = deg_to_rad(50)


## Name tag colour and line by side: blue for police, orange for robbers,
## red WANTED for robbers the police are after.
func refresh_role(info: Dictionary) -> void:
	var role: String = info.get("role", "")
	var who := Social.display_name(info)
	var line: String = who
	var color := Color(1, 1, 1, 0.95)
	match role:
		"cop":
			line = "POLICE\n" + who
			color = Color(0.55, 0.72, 1.0)
		"robber":
			if info.get("jailed", false):
				line = "IN JAIL\n" + who
				color = Color(0.7, 0.7, 0.7)
			elif info.get("wanted", false):
				line = "WANTED\n" + who
				color = Color(1.0, 0.3, 0.25)
			else:
				color = Color(1.0, 0.68, 0.3)
	_tag.text = line
	_tag.modulate = UiTheme.GOLD if is_local else color
	in_car = int(info.get("car", -1)) >= 0
	visible = not in_car
	collision_layer = 0 if in_car else 2
	if not in_car:
		car_node = null


## A chat line over the head for a few seconds.
func say(text: String) -> void:
	if _bubble == null:
		_bubble = Label3D.new()
		_bubble.font = UiTheme.font_bold
		_bubble.font_size = 40
		_bubble.pixel_size = 0.0045
		_bubble.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		_bubble.modulate = Color(1, 1, 1)
		_bubble.outline_size = 14
		_bubble.outline_modulate = Color(0.05, 0.05, 0.08, 0.85)
		_bubble.width = 520.0
		_bubble.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		_bubble.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
		_bubble.name = "ChatBubble"
		add_child(_bubble)
	_bubble.text = text
	_bubble.position.y = _tag.position.y + (0.62 if _tag.text.contains("\n") else 0.38)
	_bubble.visible = true
	_bubble_left = 5.0 + text.length() * 0.05


func _process(delta: float) -> void:
	if _bubble and _bubble.visible:
		_bubble_left -= delta
		_bubble.visible = _bubble_left > 0.0


## The server moved us (new role, jail): go there at once.
func teleport(pos: Vector3) -> void:
	position = pos
	velocity = Vector3.ZERO


func _physics_process(delta: float) -> void:
	if in_car and is_local:
		if car_node:
			position = car_node.position
		velocity = Vector3.ZERO
		return
	if is_local:
		_move_local(delta)
	else:
		_follow_network(delta)


func _move_local(delta: float) -> void:
	var on_floor := is_on_floor()
	if not on_floor:
		velocity.y -= _gravity * delta
	elif jump_requested:
		velocity.y = JUMP_SPEED
	jump_requested = false

	var input := move_input.limit_length(1.0)
	if input.length() > 0.05:
		dancing = false
	var bags: int = Net.players[peer_id].bags if Net.players.has(peer_id) else 0
	var speed := (RUN_SPEED if sprint else WALK_SPEED) * Heist.speed_factor(bags)
	# Input is relative to where the camera looks.
	var forward := Vector3(sin(camera_yaw), 0, cos(camera_yaw))
	var right := Vector3(-forward.z, 0, forward.x)
	var wish := (forward * input.y + right * input.x) * speed
	var horizontal := Vector3(velocity.x, 0, velocity.z).lerp(wish, 1.0 - exp(-ACCEL * delta))
	velocity.x = horizontal.x
	velocity.z = horizontal.z
	if on_floor:
		_step_up(delta)
	move_and_slide()

	var ground_speed := Vector2(velocity.x, velocity.z).length()
	if ground_speed > 0.3:
		_facing = lerp_angle(_facing, atan2(velocity.x, velocity.z), 1.0 - exp(-TURN_SPEED * delta))
	model.rotation.y = _facing

	if dancing:
		anim_state = Net.Anim.DANCE
	elif ground_speed > (WALK_SPEED + RUN_SPEED) * 0.5:
		anim_state = Net.Anim.RUN
	elif ground_speed > 0.4:
		anim_state = Net.Anim.WALK
	else:
		anim_state = Net.Anim.IDLE
	_show_anim(anim_state, ground_speed)

	# Fell through something: back to the plaza.
	if position.y < -20.0:
		var spawn := CityLayout.spawn_point(peer_id)
		position = spawn.origin
		velocity = Vector3.ZERO
	Net.update_local_state(position, _facing, anim_state, delta)


## A capsule stops dead at a curb. When a low ledge blocks us and there is
## room above it, lift the body onto it; floor snapping settles the feet.
func _step_up(delta: float) -> void:
	var motion := Vector3(velocity.x, 0, velocity.z) * delta
	if motion.length() < 0.001:
		return
	var hit := KinematicCollision3D.new()
	if not test_move(global_transform, motion, hit) or hit.get_normal().y > 0.7:
		return
	var lift := Vector3.UP * STEP_HEIGHT
	if test_move(global_transform, lift):
		return
	var raised := global_transform.translated(lift)
	if test_move(raised, motion):
		return  # a real wall, not a step
	# Only step if there is ground to stand on within the step height.
	var landing := raised.translated(motion)
	var down := KinematicCollision3D.new()
	if not test_move(landing, -lift, down):
		return
	global_position.y += STEP_HEIGHT - down.get_travel().length() + 0.01


func _follow_network(delta: float) -> void:
	if not Net.players.has(peer_id):
		return
	var p: Dictionary = Net.players[peer_id]
	var target: Vector3 = p.pos
	var before := position
	if position.distance_to(target) > SNAP_DISTANCE:
		position = target
	else:
		position = position.lerp(target, 1.0 - exp(-SMOOTHING * delta))
	_facing = lerp_angle(_facing, p.yaw, 1.0 - exp(-SMOOTHING * delta))
	model.rotation.y = _facing
	var speed := Vector2(position.x - before.x, position.z - before.z).length() / maxf(delta, 0.001)
	anim_state = p.anim
	_show_anim(anim_state, speed)


func _show_anim(state: int, ground_speed: float) -> void:
	match state:
		Net.Anim.DANCE:
			_play("dance", 1.0)
		Net.Anim.RUN:
			_play("walk", clampf(ground_speed / RUN_SPEED, 0.6, 1.2) * RUN_ANIM_SPEED)
		Net.Anim.WALK:
			_play("walk", clampf(ground_speed / WALK_SPEED, 0.6, 1.3))
		_:
			_play("idle", 1.0)


func _play(anim: String, speed: float) -> void:
	if model.current_animation() != anim:
		model.play(anim, 0.25)
	model.set_speed(speed)
