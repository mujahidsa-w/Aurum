class_name CityPlayer
extends CharacterBody3D
## A person in the city. Our own player reads the controls and moves with
## physics; everyone else's glides smoothly to where the server says they are.

const WALK_SPEED := 1.9
const RUN_SPEED := 5.2
const JUMP_SPEED := 4.4
const ACCEL := 12.0
const TURN_SPEED := 10.0
## Ground speed (m/s) each moving animation was captured at: playback is
## scaled to match, so the feet do not slide.
const ANIM_SPEED := {
	"walk": 1.9, "run": 4.6,
	"pistol_walk": 2.4, "pistol_run": 4.5, "pistol_back": 1.4,
	"pistol_left": 2.0, "pistol_right": 2.3,
}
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
## Holding the pistol (ours: Q; others: from their anim number).
var armed := false
## Where we aim (world point), set by the city from the camera.
var aim_point := Vector3.ZERO
## Shot down: lying on the ground until we get up (see Weapons).
var down := false

var _pose: AimPose
var _gun: Node3D
var gun_kind := "pistol"          ## which gun this player holds (see Weapons.GUNS)
var _bag: Node3D
var _down_amount: float = 0.0
var _aim_amount: float = 0.0
var _lean: float = 0.0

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
	_set_gun_kind(str(Net.players.get(peer_id, {}).get("gun", "pistol")))
	_bag = Props.fitted(Props.MONEY_BAG, 0.42)
	_bag.name = "MoneyBag"
	_bag.top_level = true
	_bag.visible = false
	add_child(_bag)
	model.built.connect(_attach_pose)
	_attach_pose()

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
	if info.get("down", false):
		line = "DOWN\n" + who
		color = Color(0.75, 0.75, 0.75)
	_tag.text = line
	_tag.modulate = UiTheme.GOLD if is_local else color
	in_car = int(info.get("car", -1)) >= 0
	down = bool(info.get("down", false))
	if is_local and (down or not Weapons.can_shoot(info)):
		armed = false
	_bag.visible = int(info.get("bags", 0)) > 0 and not in_car
	_bag.scale = Vector3.ONE * (1.0 + 0.12 * minf(int(info.get("bags", 0)) - 1, 3))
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


## Our hands and body on top of the animation (see AimPose).
func _attach_pose() -> void:
	if model.skeleton == null:
		return
	_pose = AimPose.new()
	_pose.name = "AimPose"
	model.skeleton.add_child(_pose)
	_pose.setup_bones(model.skeleton, HumanModel._bone_keys(model.skeleton))
	_pose.body = model
	_pose.gun = _gun
	_pose.kind = gun_kind
	_pose.back_item = _bag


## Show the gun of this kind in the hands.
func _set_gun_kind(kind: String) -> void:
	var was_visible := _gun != null and _gun.visible
	if _gun:
		_gun.queue_free()
	gun_kind = kind if Props.SOCKETS.has(kind) else "pistol"
	_gun = Props.gun(gun_kind)
	_gun.name = "Gun"
	_gun.top_level = true
	_gun.visible = was_visible
	add_child(_gun)
	if _pose:
		_pose.gun = _gun
		_pose.kind = gun_kind


## Where the gun's muzzle is now (world).
func muzzle() -> Vector3:
	if _gun and _gun.visible:
		return _gun.global_transform * (Props.SOCKETS[gun_kind].muzzle as Vector3)
	return global_position + Vector3(0, Weapons.CHEST, 0)


func _process(delta: float) -> void:
	_update_body(delta)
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
	if down:
		move_input = Vector2.ZERO
		jump_requested = false
		dancing = false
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
	if down:
		pass  # lying still
	elif armed and not sprint:
		# Gun out: face where we aim and step sideways.
		_facing = lerp_angle(_facing, camera_yaw, 1.0 - exp(-TURN_SPEED * 1.5 * delta))
	elif ground_speed > 0.3:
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
	_show_anim(anim_state, ground_speed, Vector3(velocity.x, 0, velocity.z))

	# Fell through something: back to the plaza.
	if position.y < -20.0:
		var spawn := CityLayout.spawn_point(peer_id)
		position = spawn.origin
		velocity = Vector3.ZERO
	Net.update_local_state(position, _facing, anim_state | (Net.ARMED if armed else 0), delta)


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
	anim_state = int(p.anim) & 7
	armed = (int(p.anim) & Net.ARMED) != 0
	down = bool(p.get("down", false))
	_show_anim(anim_state, speed, Vector3(position.x - before.x, 0, position.z - before.z))


## Gun, lean and lying down, eased in and out each frame.
func _update_body(delta: float) -> void:
	var running := anim_state == Net.Anim.RUN
	var holding := armed and not down and not in_car
	var kind := str(Net.players.get(peer_id, {}).get("gun", "pistol"))
	if kind != gun_kind:
		_set_gun_kind(kind)
	_gun.visible = holding
	_aim_amount = move_toward(_aim_amount, 1.0 if holding else 0.0, delta * 5.0)
	var lean_to := 0.0
	if not down:
		lean_to = 0.16 if running else (0.04 if anim_state == Net.Anim.WALK else 0.0)
	_lean = lerpf(_lean, lean_to, 1.0 - exp(-6.0 * delta))
	_down_amount = move_toward(_down_amount, 1.0 if down else 0.0, delta * (2.5 if down else 1.5))
	_tag.position.y = lerpf(1.75 * model.look.get("height", 1.0) + 0.3, 0.8, _down_amount)
	if _pose == null:
		return
	_pose.amount = _aim_amount
	_pose.lean = _lean
	var forward := Vector3(sin(_facing), 0, cos(_facing))
	_pose.aim_dir = forward
	var pitch_to := 0.0
	if is_local and not running:
		var chest := global_position + Vector3(0, Weapons.CHEST, 0)
		var to := aim_point - chest
		if to.length() > 0.5:
			_pose.aim_dir = to.normalized()
			pitch_to = clampf(asin(clampf(_pose.aim_dir.y, -1.0, 1.0)), -0.9, 0.9)
	_pose.pitch = lerpf(_pose.pitch, pitch_to, 1.0 - exp(-12.0 * delta))
	_pose.level = not running
	if down:
		_play("down", 1.0)


## Picks the animation for what the body is doing; with the gun out the
## walk follows the direction of travel (forward, back or sideways).
func _show_anim(state: int, ground_speed: float, motion: Vector3) -> void:
	if down:
		return
	var holding := armed and not in_car
	var anim := "idle"
	match state:
		Net.Anim.DANCE:
			anim = "dance"
		Net.Anim.RUN:
			anim = "pistol_run" if holding else "run"
		Net.Anim.WALK:
			anim = "walk"
			if holding:
				var fwd := Vector3(sin(_facing), 0, cos(_facing))
				var left := Vector3(fwd.z, 0, -fwd.x)
				var m := motion.normalized()
				var ahead := m.dot(fwd)
				var aside := m.dot(left)
				if ahead > 0.5:
					anim = "pistol_walk"
				elif ahead < -0.5:
					anim = "pistol_back"
				else:
					anim = "pistol_left" if aside > 0.0 else "pistol_right"
		_:
			anim = "pistol_idle" if holding else "idle"
	var speed := 1.0
	if ANIM_SPEED.has(anim):
		speed = clampf(ground_speed / ANIM_SPEED[anim], 0.6, 1.5)
	_play(anim, speed)


func _play(anim: String, speed: float) -> void:
	if model.current_animation() != anim:
		# Getting up from the ground takes longer to blend.
		model.play(anim, 0.6 if model.current_animation() == "down" else 0.25)
	model.set_speed(speed)
