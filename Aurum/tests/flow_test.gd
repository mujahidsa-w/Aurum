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
	_check(await _wait_for("Lobby"), "register leads to lobby")
	_check(Account.display_name == USER and Account.coins == Account.START_COINS, "new profile has start coins")

	# Lobby: daily reward, locked mode, settings
	var daily := _node("DailyButton") as Button
	_check(not daily.disabled, "daily reward is claimable")
	daily.pressed.emit()
	_check(Account.coins == Account.START_COINS + Account.DAILY_REWARD, "daily reward adds coins")
	_check(daily.disabled, "daily reward cannot be claimed twice")
	_check((_node("Mode_ranked") as Button).disabled, "ranked is locked at level 1")
	_press("Mode_daily")
	_check(Account.selected_mode == "daily", "mode selection is saved")
	_press("SettingsButton")
	_check(_node("SettingsDialog") != null, "settings dialog opens")
	_press("CloseButton")
	await get_tree().process_frame
	_check(_node("SettingsDialog") == null, "settings dialog closes")

	# Runners: can't afford, confirm step, buy, level lock, equip
	_check((_node("RunnerName") as Label).text == "Goldie", "lobby shows starter runner")
	_press("RunnersButton")
	_check(await _wait_for("Runners"), "runners screen opens")
	_press("Card_shade")
	var action := _node("ActionButton") as Button
	_check(action.text.begins_with("BUY"), "unowned runner shows buy")
	action.pressed.emit()
	_check(not Account.owns_runner("shade"), "cannot buy without enough coins")
	Account.add_coins(2000)
	var before := Account.coins
	action.pressed.emit()
	_check(not Account.owns_runner("shade") and action.text.begins_with("CONFIRM"), "first tap asks to confirm")
	action.pressed.emit()
	_check(Account.owns_runner("shade") and Account.selected_runner == "shade", "second tap buys and equips")
	_check(Account.coins == before - 1500, "price is taken")
	_check(action.disabled and action.text == "EQUIPPED", "equipped runner button is disabled")
	_press("Card_dash")
	_check(action.disabled and action.text == "LOCKED", "level-locked runner cannot be bought")
	_press("Card_goldie")
	action.pressed.emit()
	_check(Account.selected_runner == "goldie", "owned runner can be equipped")
	_press("Card_shade")
	action.pressed.emit()
	_check(Account.selected_runner == "shade", "switch back to bought runner")
	_check(Account.buy_runner("shade") != "", "cannot buy the same runner twice")
	_press("BackButton")
	_check(await _wait_for("Lobby"), "back from runners to lobby")
	_check((_node("RunnerName") as Label).text == "Shade", "lobby shows equipped runner")
	var coins_now := Account.coins

	# Play -> run -> back
	_press("PlayButton")
	_check(await _wait_for("Run"), "play goes through loading to the run")
	_press("BackButton")
	_check(await _wait_for("Lobby"), "back returns to lobby")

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
	_check(Account.owns_runner("shade") and Account.selected_runner == "shade", "runners kept after sign in")
	_check(Account.selected_mode == "daily", "mode kept after sign in")

	# Session is remembered across restarts
	Account.reload(TEST_SAVE)
	_check(Account.logged_in and Account.display_name == USER, "remembered session restores profile")

	# Guest
	_press("SettingsButton")
	_press("SignOutButton")
	_check(await _wait_for("Login"), "second sign out")
	_press("GuestButton")
	_check(await _wait_for("Lobby"), "guest reaches lobby")
	_check(Account.is_guest and Account.display_name.begins_with("Guest"), "guest profile")
	_check(Account.owned_runners.size() == 1 and Account.owned_runners[0] == Runners.DEFAULT, "guest starts with only the starter runner")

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
