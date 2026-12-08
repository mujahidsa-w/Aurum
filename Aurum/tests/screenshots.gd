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
	await _shot("8a_city_plaza")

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
	await _shot("8b_city_bank")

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
	await _shot("8c_city_street")

	# From above.
	var top := Camera3D.new()
	city.add_child(top)
	top.far = 1500
	top.look_at_from_position(Vector3(-170, 140, 210), Vector3(10, 0, -10))
	top.current = true
	await _frames(30)
	await _shot("8d_city_overview")
	top.queue_free()
	city.cam.camera.current = true
	_find("MenuButton").pressed.emit()
	await _frames(20)
	await _shot("8e_city_menu")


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
