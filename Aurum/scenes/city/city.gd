extends Node3D
## The open city: builds the world, puts every connected player in it and
## gives ours the camera and controls.

const LOGIN := "res://scenes/login/login.tscn"

var local_player: CityPlayer
var cam: ThirdPersonCamera
var touch: TouchControls
var builder: CityBuilder

var _players: Node3D
var _cars: Node3D
var my_car: CityCar          ## the car we drive, or null
var _hud: CanvasLayer
var _status: Label
var _count: Label
var _menu: Control
var _mouse_captured: bool = false
var heist_hud: HeistHud
var combat: CombatHud
var chat: ChatBox
var _markers := {}          ## role -> Array[Label3D] only that side sees
var _alarm_time: float = 0.0
var _door_open: bool = false


func _ready() -> void:
	Controls.ensure()
	_build_world()
	_players = Node3D.new()
	_players.name = "Players"
	add_child(_players)
	_cars = Node3D.new()
	_cars.name = "Cars"
	add_child(_cars)
	_build_hud()

	Net.player_added.connect(_spawn)
	Net.player_removed.connect(_despawn)
	Net.disconnected.connect(_on_disconnected)
	Game.teleported.connect(func(pos: Vector3) -> void:
		if local_player: local_player.teleport(pos))
	Game.player_changed.connect(_on_player_changed)
	Game.vault_changed.connect(_show_vault)
	Game.car_changed.connect(_on_car_changed)
	Game.cars_reset.connect(_place_cars)
	Game.notice.connect(func(text: String) -> void: UiTheme.toast(text))
	Social.message.connect(_on_message)
	Game.shot.connect(_on_shot)
	Game.hit_confirmed.connect(func(_t: int) -> void: combat.show_hit())
	Game.hurt.connect(func(_amount: int) -> void: combat.show_hurt())
	if not Net.dedicated and Net.players.is_empty():
		Net.play_offline()  # opened without a connection: practice alone
	_spawn_cars()
	for id in Net.players:
		_spawn(id)
	_refresh_status()
	_build_markers()
	_show_vault()
	if local_player and str(Net.players[Net.local_id].role) == "":
		heist_hud.show_role_picker()


func _exit_tree() -> void:
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


# --- World -------------------------------------------------------------------

func _build_world() -> void:
	var env := Environment.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.16, 0.22, 0.38)
	sky_mat.sky_horizon_color = Color(0.93, 0.66, 0.45)
	sky_mat.sky_curve = 0.12
	sky_mat.ground_horizon_color = Color(0.55, 0.42, 0.34)
	sky_mat.ground_bottom_color = Color(0.12, 0.1, 0.1)
	sky_mat.sun_angle_max = 18.0
	var sky := Sky.new()
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.75
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_white = 6.0
	env.glow_enabled = true
	env.glow_intensity = 0.55
	env.glow_bloom = 0.05
	env.glow_hdr_threshold = 1.1
	env.fog_enabled = true
	env.fog_light_color = Color(0.62, 0.5, 0.45)
	env.fog_density = 0.0022
	env.fog_sky_affect = 0.25
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.name = "Sun"
	sun.rotation_degrees = Vector3(-22, -38, 0)
	sun.light_color = Color(1.0, 0.8, 0.6)
	sun.light_energy = 1.35
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 110.0
	sun.directional_shadow_blend_splits = true
	add_child(sun)

	builder = CityBuilder.new()
	builder.name = "CityGeometry"
	add_child(builder)
	builder.build()


# --- Players -----------------------------------------------------------------

func _spawn(id: int) -> void:
	if Net.dedicated or _players.has_node("Player_%d" % id) or not Net.players.has(id):
		return
	var p := CityPlayer.new()
	var local := id == Net.local_id
	p.setup(id, Net.players[id], local)
	_players.add_child(p)
	if local:
		local_player = p
		cam = ThirdPersonCamera.new()
		cam.name = "Camera"
		add_child(cam)
		cam.follow(p)
	_refresh_status()


# --- Cars --------------------------------------------------------------------

func _spawn_cars() -> void:
	if Net.dedicated:
		return  # the server only keeps the numbers (see Game.cars)
	for i in Game.cars.size():
		var car := CityCar.new()
		car.setup(i, Game.cars[i])
		_cars.add_child(car)


func car_node(i: int) -> CityCar:
	return _cars.get_node_or_null("Car_%d" % i) as CityCar


## Joined a server: put every car where it really is.
func _place_cars() -> void:
	for i in Game.cars.size():
		var car := car_node(i)
		if car:
			car.position = Game.cars[i].pos
			car.rotation.y = Game.cars[i].yaw
			_on_car_changed(i)


func _on_car_changed(i: int) -> void:
	var car := car_node(i)
	if car == null or i >= Game.cars.size():
		return
	var mine := int(Game.cars[i].driver) == Net.local_id and Net.local_id != 0
	if mine and my_car != car:
		_drive(car)
	elif not mine and my_car == car:
		_walk()


## We got in: the car takes the controls and the camera.
func _drive(car: CityCar) -> void:
	my_car = car
	car.driving_local = true
	car.speed = 0.0
	car.add_collision_exception_with(local_player)
	local_player.car_node = car
	local_player.dancing = false
	local_player.armed = false
	cam.follow(car)


## We got out (or were pulled out): back on foot.
func _walk() -> void:
	var car := my_car
	my_car = null
	car.driving_local = false
	car.throttle = 0.0
	car.steer_input = 0.0
	car.handbrake = false
	car.remove_collision_exception_with(local_player)
	if local_player:
		cam.follow(local_player)
		cam.yaw = car.rotation.y


func _despawn(id: int) -> void:
	var n := _players.get_node_or_null("Player_%d" % id)
	if n:
		n.queue_free()
	_refresh_status.call_deferred()


func _physics_process(_delta: float) -> void:
	if local_player == null:
		return
	var move := Input.get_vector("move_left", "move_right", "move_back", "move_forward")
	var sprint := Input.is_action_pressed("sprint")
	if touch and touch.move != Vector2.ZERO:
		move = touch.move
		sprint = touch.running
	if _menu.visible:
		move = Vector2.ZERO
	if _menu.visible or heist_hud.picker_open() or chat.typing() or _dialog_open():
		move = Vector2.ZERO
		sprint = false
	if my_car:
		my_car.throttle = move.y
		my_car.steer_input = move.x
		my_car.handbrake = (Input.is_action_pressed("jump") or (touch != null and touch.jump_button.button_pressed)) \
				and not _menu.visible and not chat.typing()
		local_player.move_input = Vector2.ZERO
		return
	local_player.move_input = move
	local_player.sprint = sprint
	local_player.camera_yaw = cam.yaw
	local_player.aim_point = _aim_point()
	cam.aiming = local_player.armed and Input.is_action_pressed("aim") and _mouse_captured \
			and not _menu.visible


# --- Input -------------------------------------------------------------------

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("menu"):
		_toggle_menu(not _menu.visible)
		get_viewport().set_input_as_handled()
		return
	if _menu.visible or local_player == null or chat.typing() or _dialog_open():
		return
	if event.is_action_pressed("chat"):
		_capture_mouse(false)
		chat.open()
		get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("interact"):
		_action_down()
	elif event.is_action_released("interact"):
		Game.stop_action()
	elif my_car and (event.is_action_pressed("jump") or event.is_action_pressed("dance")):
		pass  # Space is the brake in a car
	elif event.is_action_pressed("gun") and not my_car:
		_toggle_gun()
	elif event.is_action_pressed("reload") and not my_car:
		Game.reload()
	elif event.is_action_pressed("fire") and local_player.armed \
			and (_mouse_captured or not event is InputEventMouseButton):
		_fire()
	elif event.is_action_pressed("jump"):
		local_player.jump_requested = true
	elif event.is_action_pressed("dance"):
		local_player.dancing = not local_player.dancing
	elif event is InputEventMouseButton and event.pressed and touch == null:
		_capture_mouse(true)
	elif event is InputEventMouseMotion and _mouse_captured:
		cam.look((event as InputEventMouseMotion).screen_relative, ThirdPersonCamera.MOUSE_SENS)


func _capture_mouse(on: bool) -> void:
	_mouse_captured = on
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED if on else Input.MOUSE_MODE_VISIBLE


# --- Guns --------------------------------------------------------------------

## Q: draw the pistol, then each bought gun in turn, then put it away.
func _toggle_gun() -> void:
	if local_player == null or my_car:
		return
	var me: Dictionary = Net.players.get(Net.local_id, {})
	if not local_player.armed and not Weapons.can_shoot(me):
		UiTheme.toast("Choose a side first." if str(me.get("role", "")) == "" else "You can't use a gun now.")
		return
	var next := Weapons.next_gun(me, Game.current_gun() if local_player.armed else "")
	if next == "":
		local_player.armed = false
		return
	Game.choose_gun(next)
	local_player.armed = true
	local_player.dancing = false


## E (or the Action button): the gun store at its counter, otherwise the
## heist actions and cars.
func _action_down() -> void:
	var me: Dictionary = Net.players.get(Net.local_id, {})
	if my_car == null and Game.my_action.is_empty() and Shop.at_counter(me.get("pos", Vector3.INF)) \
			and Heist.available(Net.local_id, Net.players, Game.vault, Game.cars).is_empty():
		_open_shop()
		return
	Game.start_action()


func _open_shop() -> void:
	if _hud.has_node("ShopDialog"):
		return
	_capture_mouse(false)
	var d := ShopDialog.new()
	d.name = "ShopDialog"
	_hud.add_child(d)


## Where the middle of the screen points in the world.
func _aim_point() -> Vector3:
	var c := cam.camera
	var from := c.global_position
	var dir := -c.global_basis.z
	var hit := _ray(from, from + dir * (Weapons.MAX_RANGE + 8.0), 1 | 2 | 4)
	return hit if hit != Vector3.INF else from + dir * (Weapons.MAX_RANGE + 8.0)


func _ray(from: Vector3, to: Vector3, mask: int) -> Vector3:
	var q := PhysicsRayQueryParameters3D.create(from, to, mask)
	if local_player:
		q.exclude = [local_player.get_rid()]
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	return hit.position if not hit.is_empty() else Vector3.INF


## Fire at the middle of the screen. We pick who we think we hit; the server
## checks it again.
func _fire() -> void:
	if local_player == null or not local_player.armed or local_player.down or my_car:
		return
	var me: Dictionary = Net.players.get(Net.local_id, {})
	var chest := local_player.global_position + Vector3(0, Weapons.CHEST, 0)
	var dir := (_aim_point() - chest).normalized()
	var reach := float(Game.current_gun_stats().range)
	var end := chest + dir * reach
	var wall := _ray(chest, end, 1)
	if wall != Vector3.INF:
		end = wall
	var target := 0
	var best := INF
	for id in Net.players:
		if id == Net.local_id:
			continue
		var q: Dictionary = Net.players[id]
		if Weapons.can_hit(me, q) != "" or not Weapons.hits(chest, dir, q.pos, 0.0, reach):
			continue
		var along := Weapons.ray_to_body(chest, dir, q.pos).y
		if along < best and along <= chest.distance_to(end):
			best = along
			target = id
	if not Game.shoot(chest, dir, target):
		return
	if target != 0:
		end = chest + dir * best
	ShotFx.show(self, local_player.muzzle(), end, target != 0, true)
	cam.kick()


## Someone else fired: show it from their gun.
func _on_shot(shooter: int, from: Vector3, to: Vector3, hit: bool) -> void:
	var node := _players.get_node_or_null("Player_%d" % shooter) as CityPlayer
	ShotFx.show(self, node.muzzle() if node else from, to, hit, false)


# --- HUD ---------------------------------------------------------------------

func _build_hud() -> void:
	_hud = CanvasLayer.new()
	_hud.name = "HUD"
	add_child(_hud)

	if Controls.use_touch():
		touch = TouchControls.new()
		touch.name = "TouchControls"
		_hud.add_child(touch)
		touch.look_dragged.connect(func(d: Vector2) -> void:
			if cam: cam.look(d, ThirdPersonCamera.TOUCH_SENS))
		touch.jump_pressed.connect(func() -> void:
			if local_player and not my_car: local_player.jump_requested = true)
		touch.dance_pressed.connect(func() -> void:
			if local_player and not my_car: local_player.dancing = not local_player.dancing)
		touch.action_down.connect(_action_down)
		touch.action_up.connect(Game.stop_action)
		touch.gun_pressed.connect(_toggle_gun)
		touch.fire_pressed.connect(_fire)
		touch.reload_pressed.connect(func() -> void:
			if not my_car: Game.reload())

	var m := MarginContainer.new()
	m.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	m.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud.add_child(m)
	UiTheme.apply_safe_area(m, 28)
	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 16)
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	m.add_child(bar)

	var chip := PanelContainer.new()
	chip.theme_type_variation = "ChipPanel"
	chip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 0)
	chip.add_child(v)
	_status = UiTheme.label("", "GoldLabel")
	_status.name = "StatusLabel"
	v.add_child(_status)
	_count = UiTheme.label("", "SmallLabel")
	_count.name = "PlayerCount"
	v.add_child(_count)
	bar.add_child(chip)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bar.add_child(spacer)
	if touch == null:
		var hint := UiTheme.label("WASD move · Shift run · E action / car / shop · Q gun (again to switch) · Click fire · Right-click aim · R reload · T chat · Esc menu", "SmallLabel")
		hint.modulate.a = 0.75
		bar.add_child(hint)
	if touch:
		var chat_button := UiTheme.button("Chat", "GhostButton", func() -> void: chat.open())
		chat_button.name = "ChatButton"
		chat_button.focus_mode = Control.FOCUS_NONE
		bar.add_child(chat_button)
	var menu_button := UiTheme.button("Menu", "GhostButton", func() -> void: _toggle_menu(true))
	menu_button.name = "MenuButton"
	menu_button.focus_mode = Control.FOCUS_NONE
	bar.add_child(menu_button)

	combat = CombatHud.new()
	combat.name = "CombatHud"
	combat.setup(touch != null)
	_hud.add_child(combat)
	heist_hud = HeistHud.new()
	heist_hud.name = "HeistHud"
	_hud.add_child(heist_hud)
	chat = ChatBox.new()
	chat.name = "Chat"
	chat.setup(touch != null)
	_hud.add_child(chat)
	if touch:
		_hud.move_child(touch, -1)  # stick and buttons above the HUD labels
	# Keep buttons, health and messages clear of a phone's notch and home bar.
	for c in [touch, combat, heist_hud, chat]:
		if c:
			UiTheme.keep_in_safe_area(c)

	_menu = _build_menu()
	_hud.add_child(_menu)


func _build_menu() -> Control:
	var shade := ColorRect.new()
	shade.name = "PauseMenu"
	shade.color = Color(0, 0, 0, 0.55)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.visible = false
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.add_child(center)
	var card := PanelContainer.new()
	card.theme_type_variation = "GlassPanel"
	card.custom_minimum_size = Vector2(560, 0)
	center.add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 18)
	card.add_child(v)
	v.add_child(UiTheme.label("AURUM CITY", "TitleLabel", HORIZONTAL_ALIGNMENT_CENTER))
	var items := [
		["Resume", "PrimaryButton", func() -> void: _toggle_menu(false)],
		["Change side", "", func() -> void:
			_toggle_menu(false)
			heist_hud.show_role_picker()],
		["Clans and top players", "", _open_clans],
		["Settings", "", _open_settings],
		["Leave city", "GhostButton", _leave],
	]
	for item in items:
		var b := UiTheme.button(item[0], item[1], item[2])
		b.name = (item[0] as String).replace(" ", "") + "Button"
		b.custom_minimum_size.y = 84
		v.add_child(b)
	return shade


func _toggle_menu(on: bool) -> void:
	_menu.visible = on
	if on:
		_capture_mouse(false)
		(_menu.find_child("ResumeButton", true, false) as Button).grab_focus()


func _open_clans() -> void:
	_toggle_menu(false)
	var d := ClanDialog.new()
	d.name = "ClanDialog"
	_hud.add_child(d)


func _dialog_open() -> bool:
	return _hud.has_node("ClanDialog") or _hud.has_node("SettingsDialog") or _hud.has_node("ShopDialog")


## A chat line: over the speaker's head as well as in the chat box.
func _on_message(from_id: int, _from_name: String, text: String, kind: String) -> void:
	if kind != "chat" or from_id == Net.local_id:
		return  # our own lines are in the chat box; over our head they would fill the screen
	var node := _players.get_node_or_null("Player_%d" % from_id) as CityPlayer
	if node:
		node.say(text)


func _open_settings() -> void:
	var d := SettingsDialog.new()
	d.name = "SettingsDialog"
	d.sign_out_requested.connect(func() -> void:
		Net.leave()
		Account.sign_out()
		SceneLoader.go_to(LOGIN))
	_hud.add_child(d)


# --- Heist -------------------------------------------------------------------

func _process(delta: float) -> void:
	if heist_hud and local_player:
		heist_hud.update(delta, touch, my_car)
		combat.update(delta, local_player.armed, cam.aiming, my_car != null)
		if touch:
			var me: Dictionary = Net.players.get(Net.local_id, {})
			touch.set_armed(local_player.armed, my_car == null and Weapons.can_shoot(me))
			touch.set_driving(my_car != null)
		# Automatic guns keep firing while the trigger is held.
		if local_player.armed and bool(Game.current_gun_stats().auto) and not _menu.visible and not _dialog_open():
			var held := (Input.is_action_pressed("fire") and _mouse_captured) \
					or (touch != null and touch.fire_button.button_pressed)
			if held:
				_fire()
	# Spinning red lights in the vault while the alarm rings.
	_alarm_time += delta
	var on := Game.alarm()
	for i in builder.alarm_lights.size():
		builder.alarm_lights[i].light_energy = (2.5 * maxf(0.0, sin(_alarm_time * 7.0 + i * PI))) if on else 0.0


func _on_player_changed(id: int) -> void:
	var node := _players.get_node_or_null("Player_%d" % id) as CityPlayer
	if node and Net.players.has(id):
		node.refresh_role(Net.players[id])
	if id == Net.local_id:
		_show_markers()


func _show_vault() -> void:
	var open: bool = Game.vault.state == Heist.Vault.OPEN or Game.vault.state == Heist.Vault.EMPTY
	for i in builder.gold_stacks.size():
		builder.gold_stacks[i].visible = i < int(Game.vault.gold)
	if open == _door_open:
		return
	_door_open = open
	var closed_pos := Heist.vault_door() + Vector3(0, 2.0, 0)
	var target := closed_pos + (Vector3(0, 0, 4.2) if open else Vector3.ZERO)
	create_tween().tween_property(builder.vault_door, "position", target, 1.6) \
			.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)


## Floating signs that keep their size on screen: robbers see the vault and
## their hideout (the jail has its own sign for everyone).
func _build_markers() -> void:
	var list := [
		["robber", "VAULT", Heist.vault_door() + Vector3(1.5, 3.2, 0), Color(1.0, 0.8, 0.3)],
		["robber", "HIDEOUT", Heist.hideout_drop() + Vector3(0, 3.5, 0), Color(1.0, 0.68, 0.3)],
	]
	for m in list:
		var l := Label3D.new()
		l.text = m[1]
		l.font = UiTheme.font_bold
		l.font_size = 64
		l.pixel_size = 0.0007
		l.fixed_size = true
		l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		l.no_depth_test = true
		l.modulate = m[3]
		l.outline_size = 12
		l.outline_modulate = Color(0, 0, 0, 0.7)
		l.position = m[2]
		l.name = "Marker_" + m[1].capitalize()
		add_child(l)
		if not _markers.has(m[0]):
			_markers[m[0]] = []
		_markers[m[0]].append(l)
	_show_markers()


func _show_markers() -> void:
	var role: String = Net.players.get(Net.local_id, {}).get("role", "")
	for r in _markers:
		for l in _markers[r]:
			l.visible = r == role


func _leave() -> void:
	Net.leave()
	SceneLoader.go_home()


func _on_disconnected(reason: String) -> void:
	UiTheme.toast(reason)
	SceneLoader.go_home()


func _refresh_status() -> void:
	if _status == null:
		return
	if Net.is_server():
		var ip := Net.lan_address()
		_status.text = "Hosting · friends join with %s" % ip if ip != "" else "Hosting"
	elif Net.is_online():
		_status.text = "Online · %s" % Net.address
	else:
		_status.text = "Practice (offline)"
	var n := Net.players.size()
	_count.text = "%d player%s in the city" % [n, "" if n == 1 else "s"]
