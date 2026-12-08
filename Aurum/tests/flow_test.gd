extends Node
## End-to-end test of the front end: boot -> login -> lobby -> run -> lobby,
## sign out, sign in again, guest. Uses its own save file.
##
## Run:  godot --headless --path . res://tests/flow_test.tscn

const TEST_SAVE := "user://test_account.cfg"
const USER := "Tester_1"
const PASS := "secret123"

var _failures: int = 0


func _ready() -> void:
	reparent.call_deferred(get_tree().root)
	_run.call_deferred()


func _run() -> void:
	# Survive scene changes: stop being the "current scene".
	get_tree().current_scene = null
	DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
	Account.reload(TEST_SAVE)

	get_tree().change_scene_to_file("res://scenes/boot/boot.tscn")
	_check(await _wait_for("Login"), "boot leads to login when signed out")

	# Wrong sign-in shows an error
	_type("NameField", "nobody")
	_type("PasswordField", "whatever")
	_press("SubmitButton")
	_check(_error_text() == "Wrong name or password.", "unknown user is rejected")

	# Register: mismatched passwords, then valid
	_press("SwitchButton")
	_check(_node("ConfirmField").visible, "register mode shows confirm field")
	_type("NameField", USER)
	_type("PasswordField", PASS)
	_type("ConfirmField", "different")
	_press("SubmitButton")
	_check(_error_text() == "Passwords do not match.", "mismatched passwords are rejected")
	_type("ConfirmField", PASS)
	_press("SubmitButton")
	_check(await _wait_for("Creator"), "register leads to the character creator")
	_check(Account.display_name == USER and Account.coins == Account.START_COINS, "new profile has start coins")
	_check(not Account.has_character(), "no character before the creator is done")

	# Character creator
	var stage := _node("CharacterStage") as CharacterStage
	_check(stage.human.look.base == "eric", "creator starts with the default look")
	await _check_animations(stage.human, "default man")
	for base in Characters.BASES:
		stage.show_look({"base": base.id})
		var anims := stage.human.player.get_animation_list()
		_check(anims.size() == 3, "%s has idle, walk and dance" % base.id)
	_check(Characters.get_base("manuel").id != "manuel", "manuel is not offered as a look")
	_press("Gender_female")
	_check(stage.human.look.base == "carla", "choosing woman switches to a female look")
	_check(_node("Base_claudia") != null and _node("Base_eric") == null, "look buttons follow the body")
	_press("Base_claudia")
	_check(stage.human.look.base == "claudia", "look button changes the model")
	(_node("HeightSlider") as HSlider).value = 1.05
	_check(is_equal_approx(stage.human.scale.y, 1.05), "height slider scales the model")
	_press("Anim_walk")
	await _check_animations(stage.human, "claudia")
	_check(not Account.has_character(), "nothing saved before pressing start")
	_press("DoneButton")
	_check(await _wait_for("Lobby"), "start leads to the lobby")
	_check(Account.character == {"gender": "female", "base": "claudia", "height": 1.05}, "character is saved")
	var lobby_stage := _node("CharacterStage") as CharacterStage
	_check(lobby_stage.human.look.base == "claudia", "lobby shows the saved character")

	# Edit, then cancel: nothing changes
	_press("EditCharacterButton")
	_check(await _wait_for("Creator"), "edit character opens the creator")
	_press("Gender_male")
	_press("CancelButton")
	_check(await _wait_for("Lobby"), "cancel returns to the lobby")
	_check(Account.character.base == "claudia", "cancel keeps the old character")

	# Lobby: daily reward, locked mode, settings
	var daily := _node("DailyButton") as Button
	_check(not daily.disabled, "daily reward is claimable")
	daily.pressed.emit()
	_check(Account.coins == Account.START_COINS + Account.DAILY_REWARD, "daily reward adds coins")
	_check(daily.disabled, "daily reward cannot be claimed twice")
	_check((_node("Mode_ranked") as Button).disabled, "ranked is locked at level 1")
	_check((_node("Mode_heist") as Button).disabled, "clan wars is shown as coming soon")
	_press("Mode_city")
	_check(Account.selected_mode == "city", "mode selection is saved")
	_press("SettingsButton")
	_check(_node("SettingsDialog") != null, "settings dialog opens")
	_press("CloseButton")
	await get_tree().process_frame
	_check(_node("SettingsDialog") == null, "settings dialog closes")

	# Play -> practice in the city -> walk -> leave
	_press("PlayButton")
	_check(_node("PlayDialog") != null, "play opens the enter-the-city window")
	_type("AddressField", "")
	_press("JoinButton")
	_check((_node("StatusLabel") as Label).text != "", "joining with no address explains why")
	_press("PracticeButton")
	_check(await _wait_for("City"), "practice opens the city")
	await _check_city()
	await _check_heist()
	_press("MenuButton")
	_check(_node("PauseMenu").visible, "menu opens")
	_press("LeavecityButton")
	_check(await _wait_for("Lobby"), "leave city returns to lobby")
	_check(Net.players.is_empty(), "leaving clears the player list")
	var coins_now := Account.coins

	# Sign out, then sign in again: progress kept
	_press("SettingsButton")
	_press("SignOutButton")
	_check(await _wait_for("Login"), "sign out returns to login")
	_check(not Account.logged_in, "signed out")
	_type("NameField", USER.to_lower())
	_type("PasswordField", PASS)
	_press("SubmitButton")
	_check(await _wait_for("Lobby"), "sign in leads to lobby")
	_check(Account.coins == coins_now, "coins kept after sign in")
	_check(Account.character.base == "claudia", "character kept after sign in")
	_check(Account.selected_mode == "city", "mode kept after sign in")

	# Session is remembered across restarts
	Account.reload(TEST_SAVE)
	_check(Account.logged_in and Account.display_name == USER, "remembered session restores profile")

	# Guest
	_press("SettingsButton")
	_press("SignOutButton")
	_check(await _wait_for("Login"), "second sign out")
	_press("GuestButton")
	_check(await _wait_for("Creator"), "new guest goes to the creator")
	_press("DoneButton")
	_check(await _wait_for("Lobby"), "guest reaches lobby")
	_check(Account.is_guest and Account.display_name.begins_with("Guest"), "guest profile")
	_check(Account.character == Characters.DEFAULT, "guest keeps the default character")

	# Name rules
	_check(Account.validate_name("ab") != "", "too-short name rejected")
	_check(Account.validate_name("bad name") != "", "space in name rejected")
	_check(Account.validate_name("ذهب_7") == "", "Arabic name accepted")

	DirAccess.remove_absolute(ProjectSettings.globalize_path(TEST_SAVE))
	if _failures == 0:
		print("ALL TESTS PASSED")
	else:
		print("%d TEST(S) FAILED" % _failures)
	get_tree().quit(1 if _failures > 0 else 0)


# --- Helpers -----------------------------------------------------------------

## The re-pointed animations must actually move this model's bones.
func _check_animations(h: HumanModel, who: String) -> void:
	var sk := h.skeleton
	var arm := sk.find_bone(HumanModel._bone_keys(sk)["upperarm_l"])
	var poses: Array[Quaternion] = []
	for i in 3:
		for f in 12:
			await get_tree().process_frame
		poses.append(sk.get_bone_pose_rotation(arm))
	var moving := not poses[0].is_equal_approx(poses[1]) or not poses[1].is_equal_approx(poses[2])
	var off_rest := not poses[2].is_equal_approx(sk.get_bone_rest(arm).basis.get_rotation_quaternion())
	_check(h.player.is_playing() and moving and off_rest, "%s: animation moves the arm" % who)

## Our player stands in the plaza, walks forward with the controls, and
## steps up onto the sidewalk curb.
func _check_city() -> void:
	var city := get_tree().current_scene
	var me: CityPlayer = city.local_player
	city.set_physics_process(false)  # the test drives the controls itself
	_check(me != null and me.model.look.base == "claudia", "our character is in the city")
	_check(city.builder.shape_count() > 200, "city has collision (%d boxes)" % city.builder.shape_count())
	for i in 30:
		await get_tree().physics_frame
	_check(me.is_on_floor(), "player stands on the ground")
	var start := me.global_position
	me.move_input = Vector2(0, 1)
	me.camera_yaw = 0.0
	for i in 60:
		me.move_input = Vector2(0, 1)
		await get_tree().physics_frame
	var walked := me.global_position - start
	_check(walked.z > 1.0 and absf(walked.x) < 0.3, "forward walks where the camera looks (%s)" % walked)
	_check(me.anim_state == Net.Anim.WALK, "walking plays the walk")
	me.sprint = true
	for i in 40:
		me.move_input = Vector2(0, 1)
		me.sprint = true
		await get_tree().physics_frame
	_check(me.anim_state == Net.Anim.RUN, "sprint plays the run")
	# Off the curb onto the street, then back up.
	var c := CityLayout.block_center(CityLayout.PLAZA)
	me.global_position = c + Vector3(0, CityLayout.CURB + 0.05, CityLayout.BLOCK * 0.5 - 1.0)
	me.camera_yaw = 0.0
	for i in 40:
		me.move_input = Vector2(0, 1)
		await get_tree().physics_frame
	_check(me.global_position.y < 0.05, "walked down onto the street (y=%.2f)" % me.global_position.y)
	me.camera_yaw = PI
	for i in 60:
		me.move_input = Vector2(0, 1)
		await get_tree().physics_frame
	_check(me.global_position.y > CityLayout.CURB - 0.02, "walked back up the curb (y=%.2f)" % me.global_position.y)
	me.move_input = Vector2.ZERO
	me.sprint = false
	city.set_physics_process(true)


## A whole robbery in practice mode, then an arrest as a cop.
func _check_heist() -> void:
	var city := get_tree().current_scene
	var me: CityPlayer = city.local_player
	_check(city.heist_hud.picker_open(), "the city asks which side to play")
	_press("Role_robber")
	await _frames(3)
	var mine: Dictionary = Net.players[Net.local_id]
	_check(mine.role == "robber", "we are a robber")
	_check(Heist.at_hideout(me.global_position) or me.global_position.distance_to(Heist.hideout_drop()) < 12.0,
			"robbers start at the hideout")
	_check(city.find_child("Marker_Vault", true, false).visible, "robbers see the vault marker")

	# Crack the vault.
	me.global_position = Heist.vault_door() + Vector3(1.6, 0.05, 0)
	await _frames(5)
	_check(Heist.available(Net.local_id, Net.players, Game.vault).get("kind") == "crack", "at the vault door we can crack it")
	Game.start_action()
	_check(Game.vault.state == Heist.Vault.CRACKING and Game.alarm(), "cracking sets off the alarm")
	_check(mine.wanted, "the robber is wanted")
	for i in 2:
		await get_tree().process_frame  # the signal comes before nodes process
	_check(city.find_child("AlarmBanner", true, false).visible, "the alarm banner shows")
	_check(city.find_child("PromptLabel", true, false).text.begins_with("Crack"), "the prompt shows the action")
	await get_tree().create_timer(Heist.CRACK_TIME + 0.4).timeout
	_check(Game.vault.state == Heist.Vault.OPEN, "the vault opens after %d s" % Heist.CRACK_TIME)
	await get_tree().create_timer(1.8).timeout
	_check(city.builder.vault_door.position.z > Heist.vault_door().z + 3.0, "the vault door slides open")

	# Grab two bags.
	me.global_position = Heist.bank_center() + Vector3(-11.0, Heist.bank_floor() + 0.05, 0)
	for i in 2:
		await _frames(3)
		Game.start_action()
		await get_tree().create_timer(Heist.GRAB_TIME + 0.3).timeout
	_check(mine.bags == 2 and Game.vault.gold == Heist.GOLD_MAX - 2, "two gold bags grabbed")
	_check(city.builder.gold_stacks[Heist.GOLD_MAX - 1].visible == false, "taken gold disappears from the vault")

	# Stash at the hideout.
	var coins_before := Account.coins
	me.global_position = Heist.hideout_drop() + Vector3(0, 0.05, 0)
	await _frames(3)
	Game.start_action()
	await get_tree().create_timer(Heist.DELIVER_TIME + 0.3).timeout
	_check(mine.bags == 0 and mine.cash == 2 * Heist.BAG_VALUE, "gold stashed for $%d" % mine.cash)
	_check(not mine.wanted, "no longer wanted after stashing")
	_check(Account.coins == coins_before + 2 * Heist.COINS_PER_BAG, "stashing gold pays lobby coins")

	# Switch to police and arrest a (pretend) wanted robber.
	Game.request_role("cop")
	_check(mine.role == "cop", "we can switch to police")
	Net.players[999] = {"name": "Thief", "look": Characters.sanitize({}), "pos": me.global_position + Vector3(1.2, 0, 0),
			"yaw": 0.0, "anim": 0, "role": "robber", "bags": 1, "wanted": true, "jailed": false, "cash": 0}
	Net.player_added.emit(999)
	await _frames(3)
	me.global_position = Net.players[999].pos + Vector3(-1.2, 0, 0)
	await _frames(3)
	var can := Heist.available(Net.local_id, Net.players, Game.vault)
	_check(can.get("kind") == "arrest" and can.get("target") == 999, "a cop next to a wanted robber can arrest")
	coins_before = Account.coins
	Game.start_action()
	await get_tree().create_timer(Heist.ARREST_TIME + 0.3).timeout
	var thief: Dictionary = Net.players[999]
	_check(thief.jailed and thief.bags == 0 and not thief.wanted, "the robber is arrested and loses the gold")
	_check(Heist.in_jail(thief.pos), "the robber is taken to jail")
	_check(Account.coins > coins_before, "arrests pay lobby coins")
	_check(Heist.can_take_role(999, "cop", Net.players) != "", "a jailed robber cannot switch sides")
	Net._remove_player(999)


func _frames(n: int) -> void:
	for i in n:
		await get_tree().physics_frame


func _check(ok: bool, what: String) -> void:
	print(("PASS  " if ok else "FAIL  ") + what)
	if not ok:
		_failures += 1


func _wait_for(scene_name: String, timeout_ms: int = 15000) -> bool:
	var end := Time.get_ticks_msec() + timeout_ms
	while Time.get_ticks_msec() < end:
		var cs := get_tree().current_scene
		if cs != null and cs.name == scene_name and not SceneLoader.busy:
			await get_tree().process_frame
			return true
		await get_tree().process_frame
	return false


func _node(node_name: String) -> Node:
	var cs := get_tree().current_scene
	return cs.find_child(node_name, true, false) if cs else null


func _type(node_name: String, text: String) -> void:
	(_node(node_name) as LineEdit).text = text


func _press(node_name: String) -> void:
	var b := _node(node_name) as BaseButton
	assert(b != null, "button not found: " + node_name)
	b.pressed.emit()


func _error_text() -> String:
	var cs := get_tree().current_scene
	for l in cs.find_children("*", "Label", true, false):
		if l.theme_type_variation == &"ErrorLabel" and l.visible:
			return l.text
	return ""
