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
	await _until(func() -> bool: return _scene_is("Lobby") and not SceneLoader.busy)
	await _frames(60)
	await _shot("5_lobby")

	_find("SettingsButton").pressed.emit()
	await _frames(30)
	await _shot("6_settings")
	_find("CloseButton").pressed.emit()
	await _frames(5)

	Account.add_coins(3000)
	_find("RunnersButton").pressed.emit()
	await _until(func() -> bool: return _scene_is("Runners") and not SceneLoader.busy)
	_find("Card_shade").pressed.emit()
	await _frames(30)
	await _shot("8_runners_shade")
	_find("ActionButton").pressed.emit()
	_find("ActionButton").pressed.emit()
	await _frames(30)
	await _shot("9_runners_bought")
	_find("Card_brick").pressed.emit()
	await _frames(30)
	await _shot("10_runners_brick")
	_find("Card_volt").pressed.emit()
	await _frames(30)
	await _shot("11_runners_volt")
	_find("Card_regent").pressed.emit()
	await _frames(30)
	await _shot("12_runners_regent")
	_find("BackButton").pressed.emit()
	await _until(func() -> bool: return _scene_is("Lobby") and not SceneLoader.busy)
	await _frames(30)
	await _shot("13_lobby_shade")

	_find("PlayButton").pressed.emit()
	await _until(func() -> bool: return _scene_is("Run") and not SceneLoader.busy)
	await _frames(20)
	await _shot("7_run")

	DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
	print("Screenshots saved to ", _out)
	get_tree().quit()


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
