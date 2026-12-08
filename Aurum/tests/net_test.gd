extends Node
## Online test with real separate programs on this computer:
##   1. a dedicated server, a bot that walks in circles, and us;
##   2. us hosting a city, and the bot joining it.
## Checks joining, seeing each other move both ways, and leaving.
##
## Run:  godot --headless --path . res://tests/net_test.tscn

const TEST_SAVE := "user://test_net_account.cfg"
const PORT_SERVER := 24711
const PORT_HOST := 24712

var _failures: int = 0
var _pids: Array[int] = []
var _heard: Array[String] = []     ## chat lines that reached us


func _ready() -> void:
	reparent.call_deferred(get_tree().root)
	_run.call_deferred()


func _run() -> void:
	get_tree().current_scene = null
	DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
	Account.reload(TEST_SAVE)
	Account.play_as_guest()
	Social.message.connect(func(_id: int, from: String, text: String, _kind: String) -> void:
		_heard.append("%s: %s" % [from, text]))
	Account.save_character({"base": "claudia", "height": 1.0})

	await _dedicated_server_round()
	await _host_round()

	for pid in _pids:
		OS.kill(pid)
	DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
	print("ALL TESTS PASSED" if _failures == 0 else "%d TEST(S) FAILED" % _failures)
	get_tree().quit(0 if _failures == 0 else 1)


func _dedicated_server_round() -> void:
	var clans_file := OS.get_user_data_dir().path_join("net_test_clans.json")
	DirAccess.remove_absolute(clans_file)
	var accounts_file := OS.get_user_data_dir().path_join("net_test_accounts.json")
	DirAccess.remove_absolute(accounts_file)
	_pids.append(_launch(["--", "--server", "--port", str(PORT_SERVER), "--clans", clans_file, "--accounts", accounts_file]))
	await _sleep(2.0)
	var seen_file := OS.get_user_data_dir().path_join("net_bot_a.json")
	DirAccess.remove_absolute(seen_file)
	var bot := _launch(["res://tests/net_bot.tscn", "--", "--port", str(PORT_SERVER), "--out", seen_file, "--seconds", "16", "--role", "robber", "--drive", "--social"])
	_pids.append(bot)
	await _sleep(2.0)

	_check(Net.join("127.0.0.1", PORT_SERVER) == "", "join starts connecting")
	_check(await _until(func() -> bool: return Net.players.has(Net.local_id), 10.0), "server accepts us")
	_check(not Net.players.has(1), "a dedicated server has no player of its own")
	var bot_id := await _wait_other()
	_check(bot_id != 0, "we see the bot that joined first")
	if bot_id == 0:
		return
	_check(Net.players[bot_id].name == "RoboBot" and Net.players[bot_id].look.base == "sophia", "bot name and look arrive")

	get_tree().change_scene_to_file(SceneLoader.CITY)
	_check(await _until(func() -> bool: return get_tree().current_scene != null and get_tree().current_scene.name == "City", 10.0), "city opens online")
	var city := get_tree().current_scene
	_check(city.local_player != null and city.local_player.peer_id == Net.local_id, "our player is ours")
	var bot_node := city.get_node_or_null("Players/Player_%d" % bot_id) as CityPlayer
	_check(bot_node != null and not bot_node.is_local, "the bot appears in our city")
	if bot_node:
		var a := bot_node.global_position
		await _sleep(1.0)
		_check(bot_node.global_position.distance_to(a) > 1.0, "the bot moves in our city")
		_check(bot_node.anim_state == Net.Anim.WALK, "the bot is shown walking")

	# Walk, then check the bot saw us where we are.
	var me: CityPlayer = city.local_player
	city.set_physics_process(false)
	me.camera_yaw = me._facing
	for i in 90:
		me.move_input = Vector2(0, 1)
		await get_tree().physics_frame
	me.move_input = Vector2.ZERO
	await _sleep(0.8)
	var seen := _read_json(seen_file)
	var mine: Dictionary = seen.get(str(Net.local_id), {})
	_check(not mine.is_empty() and mine.name == Account.display_name and mine.base == "claudia", "the bot sees us with our look")
	if not mine.is_empty():
		var d := Vector2(mine.x - me.global_position.x, mine.z - me.global_position.z).length()
		_check(d < 1.0, "the bot sees us where we really are (%.2f m off)" % d)

	# Sides: the bot chose robber when it joined; we join the police.
	_check(Net.players[bot_id].role == "robber", "the bot's side reaches us")
	_check(await _until(func() -> bool:
		# (it may already be off in the getaway car parked outside)
		return int(Net.players[bot_id].car) >= 0 \
				or Net.players[bot_id].pos.distance_to(Heist.spawn_for("robber", bot_id)) < 14.0, 3.0),
			"the server sent the robber to the hideout")
	Game.request_role("cop")
	_check(await _until(func() -> bool: return Net.players[Net.local_id].role == "cop", 3.0), "the server lets us join the police")
	await _sleep(0.3)
	_check(me.global_position.distance_to(Heist.spawn_for("cop", Net.local_id)) < 1.0, "the server moved us to the police station")
	_check((bot_node.find_children("*", "Label3D", false, false)[0] as Label3D).text == Social.display_name(Net.players[bot_id]),
			"a robber who is not wanted shows only their name")
	Game.start_action()
	await _sleep(0.3)
	_check(Game.my_action.is_empty(), "the server refuses an action with nothing to do")

	# Chat and clans: the bot made a clan and said hello; we answer.
	_check(await _until(func() -> bool: return Social.clans.has("ROBO") and Net.players[bot_id].clan == "ROBO", 5.0),
			"the bot's new clan reaches us")
	_check(bot_node.find_children("*", "Label3D", false, false)[0].text.contains("[ROBO] RoboBot"), "the bot's tag shows over its head")
	_check(FileAccess.get_file_as_string(clans_file).contains("Robo Crew"), "the server saved the clan")
	_check(await _until(func() -> bool: return _heard.has("[ROBO] RoboBot: hello from the bot"), 5.0), "we read the bot's chat line")
	Social.send_chat("hi bot")
	await _sleep(0.8)
	_check(str(_read_json(seen_file).get("heard", "")) == "%s: hi bot" % Account.display_name, "the bot reads our chat line")

	# Cars: the bot takes the getaway car and drives; we see it move.
	_check(await _until(func() -> bool: return int(Game.cars[3].driver) == bot_id, 6.0), "the server gives the bot the getaway car")
	_check(int(Net.players[bot_id].car) == 3, "we know the bot is driving")
	var bot_car := city.car_node(3) as CityCar
	if bot_car:
		var a := bot_car.global_position
		await _sleep(1.0)
		_check(bot_car.global_position.distance_to(a) > 3.0, "the bot's car drives in our city (%.1f m)" % bot_car.global_position.distance_to(a))
		_check(not bot_node.visible, "the bot's body is hidden while it drives")
		_check(absf(bot_car.speed - 6.0) < 0.5, "the car's speed arrives (wheels turn)")

	# The bot leaves: it disappears for us.
	_check(await _until(func() -> bool: return not Net.players.has(bot_id), 15.0), "the bot leaving is noticed")
	await get_tree().process_frame
	_check(city.get_node_or_null("Players/Player_%d" % bot_id) == null, "the bot is removed from the city")
	var saved := _read_json(accounts_file)
	_check(saved.has("robobot") and saved.robobot.key == "robo-secret".sha256_text(), "the server remembers the bot's account")
	_check(not str(saved).contains(Account.display_name), "guests are not kept")

	# Names are protected: wrong password, a guest taking the name, then the
	# real owner coming back.
	var r := await _bot_try(["--key", "wrong-secret"])
	_check(str(r.get("failed", "")).begins_with("Wrong password for RoboBot"), "a wrong password is turned away (%s)" % r.get("failed", "joined!"))
	r = await _bot_try(["--guest"])
	_check(str(r.get("failed", "")).contains("belongs to a player"), "a guest can't take a player's name")
	r = await _bot_try([])
	_check(not r.has("failed") and not r.is_empty(), "the owner signs back in")
	_check(await _until(func() -> bool:
		for id in Net.players:
			if Net.players[id].name == "RoboBot":
				return Net.players[id].clan == "ROBO"
		return false, 5.0), "the owner gets the clan tag back")
	Net.leave()
	get_tree().unload_current_scene()
	await _sleep(0.3)


func _host_round() -> void:
	_check(Net.host(PORT_HOST) == "", "we can host a city")
	_check(Net.is_server() and Net.players.has(1), "the host plays as player 1")
	get_tree().change_scene_to_file(SceneLoader.CITY)
	await _until(func() -> bool: return get_tree().current_scene != null and get_tree().current_scene.name == "City", 10.0)
	var city := get_tree().current_scene
	var seen_file := OS.get_user_data_dir().path_join("net_bot_b.json")
	DirAccess.remove_absolute(seen_file)
	_pids.append(_launch(["res://tests/net_bot.tscn", "--", "--port", str(PORT_HOST), "--out", seen_file, "--seconds", "8"]))
	var bot_id := await _wait_other()
	_check(bot_id != 0, "a friend can join our city")
	_check(await _until(func() -> bool: return city.get_node_or_null("Players/Player_%d" % bot_id) != null, 5.0), "the friend appears in our city")
	await _sleep(1.0)
	var seen := _read_json(seen_file)
	_check(seen.has("1") and seen["1"].name == Account.display_name, "the friend sees the host")
	_check(await _until(func() -> bool: return not Net.players.has(bot_id), 15.0), "the friend leaving is noticed")
	Net.leave()


# --- Helpers -----------------------------------------------------------------

func _launch(args: Array) -> int:
	var full: PackedStringArray = ["--headless", "--path", ProjectSettings.globalize_path("res://")]
	full.append_array(args)
	return OS.create_process(OS.get_executable_path(), full)


## Start a short bot that tries to join as RoboBot; what it saw or why it
## was turned away.
func _bot_try(extra: Array) -> Dictionary:
	var out := OS.get_user_data_dir().path_join("net_bot_try.json")
	DirAccess.remove_absolute(out)
	var args := ["res://tests/net_bot.tscn", "--", "--port", str(PORT_SERVER), "--out", out, "--seconds", "3"]
	args.append_array(extra)
	_pids.append(_launch(args))
	await _until(func() -> bool: return FileAccess.file_exists(out), 15.0)
	await _sleep(0.2)
	return _read_json(out)


func _wait_other() -> int:
	var found := [0]
	await _until(func() -> bool:
		for id in Net.players:
			if id != Net.local_id:
				found[0] = id
				return true
		return false, 15.0)
	return found[0]


func _until(cond: Callable, seconds: float) -> bool:
	var end := Time.get_ticks_msec() + int(seconds * 1000)
	while Time.get_ticks_msec() < end:
		if cond.call():
			return true
		await get_tree().process_frame
	return cond.call()


func _sleep(seconds: float) -> void:
	await get_tree().create_timer(seconds).timeout


static func _read_json(path: String) -> Dictionary:
	if not FileAccess.file_exists(path):
		return {}
	var data = JSON.parse_string(FileAccess.get_file_as_string(path))
	return data if data is Dictionary else {}


func _check(ok: bool, what: String) -> void:
	print(("PASS  " if ok else "FAIL  ") + what)
	if not ok:
		_failures += 1
