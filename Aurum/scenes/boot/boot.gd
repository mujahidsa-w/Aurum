extends Control
## First screen: the Aurum logo, then the login screen (or the lobby when the
## player is still signed in).

const LOGIN := "res://scenes/login/login.tscn"


func _ready() -> void:
	# Dedicated server:  godot --headless --path . -- --server [--port N]
	var args := OS.get_cmdline_user_args()
	if args.has("--server"):
		_start_server(args)
		return
	add_child(AurumBackground.new())

	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(center)
	var logo := UiTheme.make_logo(180)
	center.add_child(logo)

	logo.modulate.a = 0.0
	var tw := create_tween()
	tw.tween_property(logo, "modulate:a", 1.0, 0.7).set_trans(Tween.TRANS_SINE)
	tw.tween_interval(0.9)
	await tw.finished
	if Account.logged_in:
		SceneLoader.go_home()
	else:
		SceneLoader.go_to(LOGIN)


func _start_server(args: PackedStringArray) -> void:
	var port := Net.DEFAULT_PORT
	var i := args.find("--port")
	if i >= 0 and i + 1 < args.size():
		port = int(args[i + 1])
	var c := args.find("--clans")      # where to keep the clans (default user://clans.json)
	if c >= 0 and c + 1 < args.size():
		Social.save_path = args[c + 1]
	var a := args.find("--accounts")   # where to keep players (default user://server_accounts.json)
	if a >= 0 and a + 1 < args.size():
		Net.accounts_path = args[a + 1]
	var err := Net.start_dedicated(port)
	if err != "":
		printerr(err)
		get_tree().quit(1)
		return
	get_tree().change_scene_to_file.call_deferred(SceneLoader.CITY)
