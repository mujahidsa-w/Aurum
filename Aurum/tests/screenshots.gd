extends Node
## Saves a PNG of each front-end screen. Needs a real renderer (not --headless).
##
## Run:  godot --path . res://tests/screenshots.tscn -- <output folder>

const TEST_SAVE := "user://test_account.cfg"

var _out: String = ""


func _ready() -> void:
	var args := OS.get_cmdline_user_args()
	_out = args[0] if args.size() > 0 else OS.get_user_data_dir().path_join("screenshots")
	DirAccess.make_dir_recursive_absolute(_out)
	reparent.call_deferred(get_tree().root)
	_run.call_deferred()


func _run() -> void:
	get_tree().current_scene = null
	DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
	Account.reload(TEST_SAVE)
	Net.accounts_path = "user://shots_server_accounts.json"
	DirAccess.remove_absolute(ProjectSettings.globalize_path(Net.accounts_path))
	Controls.force_touch = OS.get_cmdline_user_args().has("--touch")
	if OS.get_cmdline_user_args().has("--social"):
		Account.register("Mojo", "secret123", "secret123")
		Account.save_character({"base": "nathan", "height": 1.0})
		Social.save_path = "user://shots_clans.json"
		DirAccess.remove_absolute(ProjectSettings.globalize_path(Social.save_path))
		Net.play_offline()
		get_tree().change_scene_to_file(SceneLoader.CITY)
		await _until(func() -> bool: return _scene_is("City"))
		await _frames(30)
		_find("Role_robber").pressed.emit()
		await _social_shots()
		DirAccess.remove_absolute(ProjectSettings.globalize_path(Social.save_path))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
		get_tree().quit()
		return
	if OS.get_cmdline_user_args().has("--guns"):
		Account.register("Mojo", "secret123", "secret123")
		Account.save_character({"base": "nathan", "height": 1.0})
		Net.play_offline()
		get_tree().change_scene_to_file(SceneLoader.CITY)
		await _until(func() -> bool: return _scene_is("City"))
		await _frames(30)
		_find("Role_cop").pressed.emit()
		await _prop_shots()
		await _gun_shots()
		DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
		get_tree().quit()
		return
	if OS.get_cmdline_user_args().has("--cars"):
		# Quickest path: only the cars.
		Account.register("Mojo", "secret123", "secret123")
		Account.save_character({"base": "nathan", "height": 1.0})
		Net.play_offline()
		get_tree().change_scene_to_file(SceneLoader.CITY)
		await _until(func() -> bool: return _scene_is("City"))
		await _frames(30)
		_find("Role_cop").pressed.emit()
		await _car_shots()
		DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
		get_tree().quit()
		return
	if OS.get_cmdline_user_args().has("--city"):
		# Quick path: only the city.
		Account.register("Mojo", "secret123", "secret123")
		Account.save_character({"base": "nathan", "height": 1.0})
		Net.play_offline()
		get_tree().change_scene_to_file(SceneLoader.CITY)
		await _until(func() -> bool: return _scene_is("City"))
		await _city_shots()
		DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
		get_tree().quit()
		return

	get_tree().change_scene_to_file("res://scenes/boot/boot.tscn")
	await _frames(40)
	await _shot("1_boot")
	await _until(func() -> bool: return _scene_is("Loading"))
	await _frames(30)
	await _shot("2_loading")
	await _until(func() -> bool: return _scene_is("Login") and not SceneLoader.busy)
	await _frames(20)
	await _shot("3_login")

	_find("SwitchButton").pressed.emit()
	(_find("NameField") as LineEdit).text = "Mojo"
	(_find("PasswordField") as LineEdit).text = "secret123"
	(_find("ConfirmField") as LineEdit).text = "nope"
	_find("SubmitButton").pressed.emit()
	await _frames(20)
	await _shot("4_register_error")

	(_find("ConfirmField") as LineEdit).text = "secret123"
	_find("SubmitButton").pressed.emit()
	await _until(func() -> bool: return _scene_is("Creator") and not SceneLoader.busy)
	await _frames(60)
	await _shot("5a_creator_man")
	_find("Base_nathan").pressed.emit()
	await _frames(40)
	await _shot("5b_creator_nathan")
	_find("Gender_female").pressed.emit()
	_find("Base_sophia").pressed.emit()
	await _frames(40)
	await _shot("5c_creator_sophia")
	_find("Base_claudia").pressed.emit()
	_find("Anim_walk").pressed.emit()
	await _frames(50)
	await _shot("5d_creator_claudia_walk")
	_find("Anim_dance").pressed.emit()
	_find("Gender_male").pressed.emit()
	_find("Base_nathan").pressed.emit()
	await _frames(70)
	await _shot("5e_creator_nathan_dance")
	_find("DoneButton").pressed.emit()
	await _until(func() -> bool: return _scene_is("Lobby") and not SceneLoader.busy)
	await _frames(60)
	await _shot("5_lobby")

	_find("SettingsButton").pressed.emit()
	await _frames(30)
	await _shot("6_settings")
	_find("CloseButton").pressed.emit()
	await _frames(5)

	_find("PlayButton").pressed.emit()
	await _frames(20)
	await _shot("7_play")
	_find("PracticeButton").pressed.emit()
	await _until(func() -> bool: return _scene_is("City") and not SceneLoader.busy)
	await _city_shots()

	DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
	print("Screenshots saved to ", _out)
	get_tree().quit()


## The city: our player at the plaza with a second (pretend) player dancing
## next to them, a walk down the street, and the view from above.
func _city_shots() -> void:
	var city := get_tree().current_scene
	var me: CityPlayer = city.local_player
	var friend_pos := me.global_position + Basis(Vector3.UP, me._facing) * Vector3(1.6, 0, 2.2)
	Net.players[999] = {"name": "Layla", "look": Characters.sanitize({"base": "claudia"}),
			"pos": friend_pos, "yaw": me._facing + PI * 0.8, "anim": Net.Anim.DANCE}
	Net.player_added.emit(999)
	city.cam.yaw = me._facing + 0.5
	city.cam.pitch = deg_to_rad(-8)
	await _frames(90)
	await _shot("8a_choose_side")
	city.heist_hud._picker.visible = false
	await _frames(5)
	await _shot("8b_city_plaza")

	# Walk out of the plaza toward the bank.
	city.set_physics_process(false)
	city.cam.yaw = me._facing
	me.camera_yaw = me._facing
	for i in 150:
		me.move_input = Vector2(0, 1)
		me.sprint = true
		await get_tree().physics_frame
	me.move_input = Vector2.ZERO
	me.sprint = false
	await _frames(40)
	await _shot("8c_city_bank")

	# Down a street.
	var c := CityLayout.block_center(Vector2i(1, 3))
	me.global_position = c + Vector3(CityLayout.BLOCK * 0.5 + CityLayout.STREET * 0.5, 0.05, 0)
	me._facing = 0.0
	me.camera_yaw = 0.0
	city.cam.yaw = 0.0
	city.cam.pitch = deg_to_rad(-4)
	for i in 50:
		me.move_input = Vector2(0, 1)
		await get_tree().physics_frame
	await _frames(30)
	await _shot("8d_city_street")

	# From above.
	var top := Camera3D.new()
	city.add_child(top)
	top.far = 1500
	top.look_at_from_position(Vector3(-170, 140, 210), Vector3(10, 0, -10))
	top.current = true
	await _frames(30)
	await _shot("8e_city_overview")
	top.queue_free()
	city.cam.camera.current = true
	_find("MenuButton").pressed.emit()
	await _frames(20)
	await _shot("8f_city_menu")
	_find("ResumeButton").pressed.emit()
	await _heist_shots(city, me)
	await _car_shots()


## Robber at the vault: cracking with the alarm on, then inside the open
## vault; and the jail seen as a cop.
func _heist_shots(city: Node, me: CityPlayer) -> void:
	_find("Role_robber").pressed.emit()
	await _frames(5)
	var face_vault := -PI * 0.5
	me.global_position = Heist.vault_door() + Vector3(1.6, 0.05, 0.6)
	me._facing = face_vault
	me.camera_yaw = face_vault
	city.cam.yaw = face_vault + 0.35
	city.cam.pitch = deg_to_rad(-10)
	await _frames(10)
	Game.start_action()
	await get_tree().create_timer(3.0).timeout
	await _shot("9a_heist_cracking")
	await get_tree().create_timer(Heist.CRACK_TIME).timeout
	me.global_position = Heist.bank_center() + Vector3(-10.2, Heist.bank_floor() + 0.05, 1.5)
	city.cam.yaw = face_vault - 0.3
	await _frames(10)
	Game.start_action()
	await get_tree().create_timer(1.2).timeout
	await _shot("9b_heist_vault")
	await get_tree().create_timer(Heist.GRAB_TIME).timeout
	me.global_position = Heist.hideout_drop() + Vector3(1.0, 0.05, 2.0)
	me._facing = PI
	city.cam.yaw = PI + 0.3
	city.cam.pitch = deg_to_rad(-14)
	await _frames(40)
	await _shot("9c_heist_hideout")
	Game.start_action()
	await get_tree().create_timer(Heist.DELIVER_TIME + 0.5).timeout
	Game.request_role("cop")
	var j := Heist.jail_center()
	Net.players[998] = {"name": "Thief", "look": Characters.sanitize({"base": "eric"}), "pos": j + Vector3(0, 0.05, 0),
			"yaw": 0.0, "anim": 0, "role": "robber", "bags": 0, "wanted": false, "jailed": true, "cash": 0}
	Net.player_added.emit(998)
	me.global_position = j + Vector3(1.2, 0.05, 4.6)
	me._facing = PI
	await _frames(40)
	var view := Camera3D.new()
	city.add_child(view)
	view.look_at_from_position(j + Vector3(5.5, 3.2, 10.5), j + Vector3(0, 1.2, 0))
	view.current = true
	await _frames(20)
	await _shot("9d_cop_jail")
	view.queue_free()
	city.cam.camera.current = true


## As a cop: next to the cruisers, then driving one down the street with
## the lights on; and the getaway cars outside the hideout.
func _car_shots() -> void:
	var city := get_tree().current_scene
	var me: CityPlayer = city.local_player
	var cruiser: Dictionary = Game.cars[1]
	me.global_position = Vehicles.exit_point(cruiser) + Vector3(0, 0, 0.6)
	me._facing = cruiser.yaw
	city.cam.yaw = cruiser.yaw - 2.2
	city.cam.pitch = deg_to_rad(-12)
	await _frames(40)
	await _shot("10a_cars_police_lot")
	Game.start_action()
	await _frames(5)
	var car: CityCar = city.my_car
	city.set_physics_process(false)
	for i in 100:
		car.throttle = 1.0
		car.steer_input = 0.0
		await get_tree().physics_frame
	# Turn into the street, then along it.
	for i in 60:
		car.throttle = 0.6
		car.steer_input = -1.0
		await get_tree().physics_frame
	for i in 70:
		car.throttle = 1.0
		car.steer_input = 0.0
		await get_tree().physics_frame
	await _shot("10b_cars_driving")
	for i in 40:
		car.throttle = 0.0
		car.handbrake = true
		await get_tree().physics_frame
	car.handbrake = false
	city.set_physics_process(true)
	Game.start_action()
	await _frames(10)
	var view := Camera3D.new()
	city.add_child(view)
	var getaway: Vector3 = (Game.cars[3].pos + Game.cars[4].pos) * 0.5
	view.look_at_from_position(getaway + Vector3(-3.0, 2.2, 8.5), getaway + Vector3(0, 0.5, -1.0))
	view.current = true
	await _frames(30)
	await _shot("10c_cars_getaway")
	var parked: Dictionary = Game.cars[8]
	var side := Basis(Vector3.UP, parked.yaw) * Vector3(-4.0, 1.5, 3.5)
	view.look_at_from_position((parked.pos as Vector3) + side, (parked.pos as Vector3) + Vector3(0, 0.6, 0))
	await _frames(30)
	await _shot("10d_cars_parked")
	view.queue_free()
	city.cam.camera.current = true


## Chat with a line over a friend's head, then the clan window.
func _social_shots() -> void:
	var city := get_tree().current_scene
	var me: CityPlayer = city.local_player
	Social.create_clan("Gold Diggers", "GD")
	Social.add_clan_cash(Net.local_id, 35000)
	Social.clans["NITE"] = {"name": "Night Owls", "tag": "NITE", "leader": "Sam", "members": ["Sam", "Rita", "Omar"], "cash": 20000}
	Social.clans["BLUE"] = {"name": "Blue Line", "tag": "BLUE", "leader": "Kai", "members": ["Kai"], "cash": 5000}
	Net.players[996] = {"name": "Layla", "look": Characters.sanitize({"base": "sophia"}),
			"pos": me.global_position + me.global_transform.basis * Vector3(0, 0, 0) + Vector3(sin(me._facing), 0, cos(me._facing)) * 2.2,
			"yaw": me._facing + PI, "anim": 0, "role": "robber", "bags": 0, "wanted": false, "jailed": false, "cash": 0, "car": -1, "clan": ""}
	Net.player_added.emit(996)
	Social._join(996, "GD")
	await _frames(10)
	city.cam.yaw = me._facing + 0.35
	city.cam.pitch = deg_to_rad(-8)
	Social._chat(996, "Vault at 8? I'll bring the getaway car")
	Social._chat(Net.local_id, "Deal. Meet at the hideout")
	Social._chat(996, "/c cops are parked by the bank, go round the back")
	await _frames(40)
	await _shot("11a_chat")
	city._open_clans()
	await _frames(20)
	await _shot("11b_clans")
	var k := "x".sha256_text()
	for row in [["Sam", 65000, 9, 2], ["Rita", 40000, 6, 0], ["Kai", 5000, 1, 7], ["Omar", 15000, 2, 1]]:
		Net.accounts.create(row[0], k)
		Net.accounts.add_stat(row[0], "stashed", row[1])
		Net.accounts.add_stat(row[0], "heists", row[2])
		Net.accounts.add_stat(row[0], "arrests", row[3])
	Net.accounts.add_stat("Mojo", "stashed", 35000)
	Net.accounts.add_stat("Mojo", "heists", 4)
	Net.accounts.add_stat("Mojo", "arrests", 3)
	_find("Tab_players").pressed.emit()
	await _frames(20)
	await _shot("11c_top_players")
	DirAccess.remove_absolute(ProjectSettings.globalize_path(Net.accounts_path))


## A cop draws on a wanted robber carrying gold: aiming over the shoulder,
## the pose from the side, the robber shot down.
func _gun_shots() -> void:
	var city := get_tree().current_scene
	var me: CityPlayer = city.local_player
	var spot := CityLayout.block_center(Vector2i(1, 3)) + Vector3(CityLayout.BLOCK * 0.5 + CityLayout.STREET * 0.5, 0.05, 0)
	me.global_position = spot
	me._facing = 0.0
	city.cam.yaw = 0.0
	city.cam.pitch = deg_to_rad(-6)
	var robber_pos := spot + Vector3(0.6, 0, 7.0)
	Net.players[995] = {"name": "Rami", "look": Characters.sanitize({"base": "manuel"}),
			"pos": robber_pos, "yaw": PI, "anim": Net.Anim.IDLE | Net.ARMED, "role": "robber", "bags": 2,
			"wanted": true, "jailed": false, "cash": 0, "car": -1, "clan": "", "hp": 100, "down": false}
	Net.player_added.emit(995)
	await _frames(10)
	city._toggle_gun()
	await _frames(40)
	await _shot("12a_gun_aim")
	var view := Camera3D.new()
	city.add_child(view)
	view.look_at_from_position(spot + Vector3(-1.9, 1.5, 1.2), spot + Vector3(0.3, 1.25, 0.3))
	view.current = true
	await _frames(10)
	await _shot("12b_gun_pose")
	view.look_at_from_position(robber_pos + Vector3(1.8, 1.5, -1.6), robber_pos + Vector3(0, 1.0, 0))
	await _frames(10)
	await _shot("12c_robber_bag")
	view.queue_free()
	city.cam.camera.current = true
	# Put the crosshair on the robber's chest.
	for i in 4:
		var to: Vector3 = robber_pos + Vector3(0, 1.3, 0) - city.cam.camera.global_position
		city.cam.yaw = atan2(to.x, to.z)
		city.cam.pitch = atan2(to.y, Vector2(to.x, to.z).length())
		await _frames(3)
	for i in 4:
		Game._next_shot_ms = 0
		Game._guns.erase(Net.local_id)
		city._fire()
		if i == 0:
			await _frames(1)
			await _shot("12d_gun_fire")
		await _frames(8)
	await _frames(60)
	await _shot("12e_robber_down")
	# The AK, bought at the gun store.
	var mine: Dictionary = Net.players[Net.local_id]
	mine.guns = ["ak"]
	city._toggle_gun()
	city.cam.yaw = 0.0
	city.cam.pitch = deg_to_rad(-6)
	me._facing = 0.0
	await _frames(40)
	await _shot("12f_ak_aim")
	var side := Camera3D.new()
	city.add_child(side)
	side.look_at_from_position(me.global_position + Vector3(-1.6, 1.5, 1.3), me.global_position + Vector3(0.1, 1.3, 0.4))
	side.current = true
	await _frames(10)
	await _shot("12g_ak_pose")
	side.look_at_from_position(me.global_position + Vector3(1.4, 1.45, 1.1), me.global_position + Vector3(0.0, 1.3, 0.4))
	await _frames(10)
	await _shot("12h_ak_pose_right")
	# The gun store, from the street and inside.
	var store := Shop.store_center()
	side.look_at_from_position(store + Vector3(10, 4, -24), store + Vector3(0, 2, -6))
	await _frames(20)
	await _shot("12i_gun_store")
	side.look_at_from_position(store + Vector3(-3, 2.2, -6.5), store + Vector3(0.5, 1.2, 3.5))
	await _frames(20)
	await _shot("12j_gun_store_inside")
	side.queue_free()
	city.cam.camera.current = true


## The things in the city: gold in the vault, cash on the bank counter,
## the take at the hideout, street furniture and the park's grass.
func _prop_shots() -> void:
	var city := get_tree().current_scene
	city.heist_hud._picker.visible = false
	var view := Camera3D.new()
	view.far = 600
	city.add_child(view)
	view.current = true
	var bank := CityLayout.block_center(CityLayout.BANK)
	var y := Heist.bank_floor()
	city.builder.vault_door.position.z += 4.2
	view.look_at_from_position(Vector3(bank.x - 9.5, y + 2.3, bank.z - 7.5), Vector3(bank.x - 12.0, y + 0.4, bank.z + 1.0))
	await _frames(20)
	await _shot("13a_vault_gold")
	view.look_at_from_position(Vector3(bank.x + 3.6, y + 2.0, bank.z - 9.0), Vector3(bank.x + 1.5, y + 1.1, bank.z - 3.0))
	await _frames(10)
	await _shot("13b_bank_cash")
	var drop := Heist.hideout_drop()
	view.look_at_from_position(drop + Vector3(8.5, 2.2, 4.5), drop + Vector3(6.0, 0.6, 0.7))
	await _frames(10)
	await _shot("13c_hideout_take")
	var c := CityLayout.block_center(Vector2i(1, 3))
	var edge := c + Vector3(CityLayout.BLOCK * 0.5, 0, 0)
	view.look_at_from_position(edge + Vector3(4.0, 1.7, 8.0), edge + Vector3(-0.8, 0.5, -2.0))
	await _frames(10)
	await _shot("13d_street_props")
	var park := CityLayout.block_center(CityLayout.PARK)
	view.look_at_from_position(park + Vector3(14.0, 1.4, 14.0), park + Vector3(0, 0.3, 0))
	await _frames(20)
	await _shot("13e_park_grass")
	view.look_at_from_position(park + Vector3(3.0, 0.6, 9.5), park + Vector3(0, 0.15, 6.0))
	await _frames(10)
	await _shot("13f_grass_close")
	city.builder.vault_door.position.z -= 4.2
	view.queue_free()
	city.cam.camera.current = true


func _shot(file: String) -> void:
	await RenderingServer.frame_post_draw
	var img := get_viewport().get_texture().get_image()
	img.save_png(_out.path_join(file + ".png"))


func _frames(n: int) -> void:
	for i in n:
		await get_tree().process_frame


func _until(cond: Callable, timeout_ms: int = 15000) -> void:
	var end := Time.get_ticks_msec() + timeout_ms
	while not cond.call() and Time.get_ticks_msec() < end:
		await get_tree().process_frame


func _scene_is(n: String) -> bool:
	var cs := get_tree().current_scene
	return cs != null and cs.name == n


func _find(n: String):  # untyped: returns buttons and text fields
	return get_tree().current_scene.find_child(n, true, false)
