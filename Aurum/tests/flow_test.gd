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
	Net.accounts_path = "user://test_server_accounts.json"
	DirAccess.remove_absolute(ProjectSettings.globalize_path(Net.accounts_path))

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
		_check(anims.size() == 3 + HumanModel.BAKED.size(), "%s has idle, walk, dance and the baked moves" % base.id)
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
	await _check_cars()
	await _check_guns()
	await _check_social()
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
	DirAccess.remove_absolute(ProjectSettings.globalize_path(Net.accounts_path))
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
	for kind in Props.TREE_KINDS:
		var t := Props.tree(kind, 7.5)
		var foot := Vector3.ZERO
		var n := 0
		for mi in t.get_children():
			if not ((mi as MeshInstance3D).material_override.resource_name.contains("bark")):
				continue
			for v in (mi as MeshInstance3D).mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]:
				var p: Vector3 = v * (mi as MeshInstance3D).scale.x
				if p.y < 0.5:
					foot += p
					n += 1
		foot /= maxi(n, 1)
		_check(n > 0 and Vector2(foot.x, foot.z).length() < 0.3,
				"tree %d stands on its own trunk (%.2f m off)" % [kind, Vector2(foot.x, foot.z).length()])
		t.free()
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


## As a cop: get into a police cruiser, drive, brake, steer, climb a kerb,
## get out; and the rules about who may drive and who can be arrested.
func _check_cars() -> void:
	var city := get_tree().current_scene
	var me: CityPlayer = city.local_player
	var mine: Dictionary = Net.players[Net.local_id]
	_check(Game.cars.size() == Vehicles.spawns().size() and Game.cars.size() >= 15, "the city has %d cars" % Game.cars.size())
	var car: CityCar = city.car_node(0)
	_check(car != null and car.kind == "police", "a police cruiser waits at the station")
	_check(car.length > 4.0 and car.length < 5.6 and car.width > 1.5 and car.width < 2.3,
			"the cruiser is car-sized (%.1f x %.1f m)" % [car.length, car.width])
	_check(car._wheels.size() == 4, "the cruiser has four wheels to turn")
	me.global_position = Vehicles.exit_point(Game.cars[0])
	await _frames(4)
	_check(city.find_child("PromptLabel", true, false).text == "Press E: Drive Police cruiser", "next to the car we are offered to drive it")
	Game.start_action()
	await _frames(2)
	_check(Game.cars[0].driver == Net.local_id and mine.car == 0 and city.my_car == car, "E gets us into the car")
	_check(not me.visible, "the driver is inside the car")
	_check(city.find_child("Speedometer", true, false).visible, "the speedometer shows while driving")

	city.set_physics_process(false)
	var start := car.global_position
	var yaw0 := car.rotation.y
	for i in 90:
		car.throttle = 1.0
		await get_tree().physics_frame
	var moved := car.global_position - start
	_check(car.speed > 8.0 and moved.length() > 5.0, "the car speeds up (%.1f m/s after %.1f m)" % [car.speed, moved.length()])
	_check(moved.normalized().dot(Vector3(sin(yaw0), 0, cos(yaw0))) > 0.95, "the car goes the way it faces")
	_check(Game.cars[0].pos.distance_to(car.global_position) < 0.01 and mine.pos.distance_to(car.global_position) < 0.01,
			"the car's position is what we send")
	_check(me.global_position.distance_to(car.global_position) < 0.5, "the driver rides along")
	await _frames(2)
	_check(city.find_child("SpeedLabel", true, false).text == "%d km/h" % car.kmh(), "the speedometer shows km/h")
	for i in 60:
		car.throttle = 0.0
		car.handbrake = true
		await get_tree().physics_frame
	car.handbrake = false
	_check(absf(car.speed) < 0.5, "the brake stops the car")
	yaw0 = car.rotation.y
	for i in 40:
		car.throttle = 0.5
		car.steer_input = 1.0
		await get_tree().physics_frame
	_check(wrapf(car.rotation.y - yaw0, -PI, PI) < -0.2, "steering right turns right")
	car.steer_input = 0.0

	# Up a kerb from the street onto the plaza.
	var c := CityLayout.block_center(CityLayout.PLAZA)
	car.speed = 0.0
	car.global_position = c + Vector3(0, 0, CityLayout.BLOCK * 0.5 + 3.5)
	car.rotation.y = PI
	await _frames(10)
	_check(absf(car.global_position.y) < 0.05, "the car sits on the street")
	for i in 70:
		car.throttle = 0.5
		await get_tree().physics_frame
	_check(car.global_position.y > CityLayout.CURB - 0.03 and car.global_position.z < c.z + CityLayout.BLOCK * 0.5 - 1.0,
			"the car drives up the kerb (y=%.2f)" % car.global_position.y)
	# Into the bank's steps: too high to drive up.
	var bank := Heist.bank_center()
	car.speed = 0.0
	car.global_position = bank + Vector3(24.0, CityLayout.CURB, 0)
	car.rotation.y = -PI * 0.5
	for i in 120:
		car.throttle = 1.0
		await get_tree().physics_frame
	_check(car.global_position.x > bank.x + 15.0 and car.global_position.y < CityLayout.CURB + 0.3,
			"the bank steps stop a car (x=%.1f)" % (car.global_position.x - bank.x))
	car.throttle = 0.0
	for i in 30:
		car.handbrake = true
		await get_tree().physics_frame
	car.handbrake = false
	city.set_physics_process(true)

	Game.start_action()
	await _frames(3)
	_check(Game.cars[0].driver == 0 and mine.car == -1 and city.my_car == null, "E again gets us out")
	_check(me.visible and me.global_position.distance_to(car.global_position) < 3.5, "we stand next to the car")
	_check(not car.driving_local, "the car is parked again")

	# Rules: only cops drive cruisers; a driver is arrested only when stopped.
	var robber := {"role": "robber", "pos": Vector3.ZERO}
	_check(Vehicles.can_enter(robber, Game.cars[0]) != "", "robbers can't take a police car")
	_check(Vehicles.can_enter(robber, Game.cars[4]) == "", "robbers can take the getaway car")
	var cars := Vehicles.initial_state()
	var cpos: Vector3 = cars[5].pos
	var ps := {
		1: {"role": "cop", "pos": Vehicles.exit_point(cars[5])},
		2: {"role": "robber", "wanted": true, "car": 5, "pos": cpos},
	}
	cars[5].driver = 2
	cars[5].speed = 20.0
	_check(Heist.available(1, ps, Game.vault, cars).is_empty(), "a robber speeding away can't be arrested")
	cars[5].speed = 0.0
	_check(Heist.available(1, ps, Game.vault, cars).get("target") == 2, "a stopped driver can be arrested")
	ps[1].car = 0
	_check(Heist.available(1, ps, Game.vault, cars).is_empty(), "a cop must be on foot to arrest")


## Guns: who may shoot whom, damage, going down, getting up, healing,
## ammo and reloading; and the aiming pose.
func _check_guns() -> void:
	var city := get_tree().current_scene
	var me: CityPlayer = city.local_player
	var mine: Dictionary = Net.players[Net.local_id]
	var cop := {"role": "cop"}
	_check(Weapons.can_hit(cop, {"role": "robber"}) != "", "cops can't shoot robbers who did nothing")
	_check(Weapons.can_hit(cop, {"role": "robber", "wanted": true}) == "", "cops may shoot wanted robbers")
	_check(Weapons.can_hit(cop, {"role": "robber", "bags": 1}) == "", "cops may shoot robbers carrying gold")
	_check(Weapons.can_hit({"role": "robber"}, cop) == "", "robbers may shoot cops")
	_check(Weapons.can_hit(cop, {"role": "cop"}) != "", "no shooting your own side")
	_check(Weapons.can_hit(cop, {"role": "robber", "wanted": true, "car": 2}) != "", "no shooting people in cars")
	_check(Weapons.hits(Vector3(0, 1.35, 0), Vector3(0, 0, 1), Vector3(0.2, 0, 10)), "a shot at the body hits")
	_check(not Weapons.hits(Vector3(0, 1.35, 0), Vector3(0, 0, 1), Vector3(1.5, 0, 10)), "a shot beside the body misses")

	Game._set_role(Net.local_id, "cop")
	await _frames(5)
	_check(int(mine.hp) == Weapons.MAX_HEALTH and not mine.down, "a new cop has full health")
	city._toggle_gun()
	await _frames(10)
	_check(me.armed and me._gun.visible, "Q draws the pistol")
	_check(me._pose != null and me._pose.amount > 0.0, "the arms come up to aim")
	var sk := me.model.skeleton
	var hip := sk.global_transform * sk.get_bone_global_pose(sk.find_bone(HumanModel._bone_keys(sk).hip)).origin
	_check(Vector2(hip.x - me.global_position.x, hip.z - me.global_position.z).length() < 0.15,
			"the body stands over the player's feet")
	_check(me.model.current_animation() == "pistol_idle", "standing with the gun plays the pistol stance")
	await _frames(40)
	await sk.skeleton_updated  # bone poses with the hands' modifier applied
	var keys := HumanModel._bone_keys(sk)
	var hand := sk.global_transform * sk.get_bone_global_pose(sk.find_bone(keys.hand_r)).origin
	_check(me._gun.global_position.distance_to(hand) < 0.15, "the pistol is in the right hand")
	var lefthand := sk.global_transform * sk.get_bone_global_pose(sk.find_bone(keys.hand_l)).origin
	_check(lefthand.distance_to(hand) < 0.2, "the left hand supports the grip (%.2f m apart)" % lefthand.distance_to(hand))
	var barrel := -me._gun.global_basis.z.normalized()
	_check(barrel.dot(me._pose.aim_dir.normalized()) > 0.9, "the barrel points where we aim (%.2f)" % barrel.dot(me._pose.aim_dir.normalized()))
	var finger_bent := sk.get_bone_pose_rotation(sk.find_bone(keys.middle_02_r)).angle_to(sk.get_bone_rest(sk.find_bone(keys.middle_02_r)).basis.get_rotation_quaternion())
	_check(finger_bent > 0.4, "the fingers close round the grip (%.2f)" % finger_bent)
	var skin := (me.model.find_children("*", "MeshInstance3D", true, false)[0] as MeshInstance3D).skin
	_check(skin != null and skin.has_meta("aurum_muscle"), "people have the athletic build")

	var spot: Vector3 = mine.pos
	var target := spot + Vector3(0, 0, 4.0)
	Net.players[997] = {"name": "Dana", "look": Characters.sanitize({"base": "carla"}), "pos": target,
			"yaw": 0.0, "anim": 0, "role": "robber", "bags": 1, "wanted": true, "jailed": false, "cash": 0,
			"car": -1, "clan": "", "hp": 100, "down": false}
	Net.player_added.emit(997)
	var chest := spot + Vector3(0, Weapons.CHEST, 0)
	var dir := (target + Vector3(0, 1.1, 0) - chest).normalized()
	var hits := []
	Game.hit_confirmed.connect(func(t: int) -> void: hits.append(t))
	var shoot := func() -> bool:
		Game._next_shot_ms = 0
		for g in Game._guns.get(Net.local_id, {}).values():
			g.next = 0
		return Game.shoot(chest, dir, 997)
	_check(shoot.call() and int(Net.players[997].hp) == 75, "a hit takes %d health" % Weapons.DAMAGE)
	_check(hits == [997], "we are told our shot landed")
	_check(not Game.shoot(chest, dir, 997), "the pistol can't fire again at once")
	for i in 3:
		shoot.call()
	var dana: Dictionary = Net.players[997]
	_check(int(dana.hp) == 0 and dana.down, "four hits put a robber down")
	_check(not Weapons.can_shoot(dana), "a downed player can't shoot")
	_check(Heist.available(997, Net.players, Game.vault, Game.cars).is_empty(), "a downed robber can't act")
	_check(Vehicles.can_enter(dana, Game.cars[0]) != "", "a downed robber can't drive away")
	_check(Game.ammo == Weapons.MAG - 4, "four bullets used")
	var down_tag := (city.find_child("Player_997", true, false) as CityPlayer)._tag.text
	_check(down_tag.begins_with("DOWN"), "others see DOWN over a downed player")
	var dana_node := city.find_child("Player_997", true, false) as CityPlayer
	for i in 30:
		if dana_node.model.current_animation() == "down":
			break
		await _frames(1)
	_check(dana_node.model.current_animation() == "down",
			"a downed player falls to the ground")
	Game._process_health(Weapons.ROBBER_DOWN_TIME + 0.5)
	_check(not dana.down and int(dana.hp) == Weapons.GET_UP_HEALTH, "a robber gets up again with %d health" % Weapons.GET_UP_HEALTH)
	Game._last_hit[997] = Time.get_ticks_msec() - int(Weapons.REGEN_DELAY * 1000) - 1000
	Game._process_health(1.0)
	_check(int(dana.hp) > Weapons.GET_UP_HEALTH, "health comes back after a while")

	# Shots can't go through walls.
	var floor_hit := Game._world_hit(chest, chest + Vector3(0, -5, 0))
	_check(floor_hit != Vector3.INF and floor_hit.y < chest.y, "the server sees the city to block shots")
	var before := int(dana.hp)
	Game._shoot(Net.local_id, chest, Vector3.DOWN, 997)
	_check(int(dana.hp) == before, "a shot into the ground hits nobody")

	# Empty the magazine: it reloads.
	for i in 12:
		shoot.call()
	_check(Game.reloading(), "an empty pistol reloads")
	Game.reload_until_ms = 0
	Game._guns.erase(Net.local_id)

	await _check_store(city, me, mine, chest, dir, shoot)

	# A cop going down gets back up at the station.
	Game._damage(Net.local_id, 100, 997)
	await _frames(3)
	_check(mine.down and me.down, "we can be shot down")
	_check(not me.armed, "going down drops the gun")
	_check(Game.down_end_ms > Time.get_ticks_msec(), "we see how long we stay down")
	Game._process_health(Weapons.COP_DOWN_TIME + 0.5)
	await _frames(3)
	_check(not mine.down and int(mine.hp) == Weapons.MAX_HEALTH, "a downed cop is back on their feet")
	_check((mine.pos as Vector3).distance_to(Heist.spawn_for("cop", Net.local_id)) < 1.5, "back at the station")
	Net._remove_player(997)
	await _frames(3)


## The gun store: buying the AK and armour with city cash, switching guns,
## the AK's numbers and armour soaking damage.
func _check_store(city: Node, me: CityPlayer, mine: Dictionary, chest: Vector3, dir: Vector3, shoot: Callable) -> void:
	var signs := city.find_children("*", "Label3D", true, false).filter(func(l: Label3D) -> bool: return l.text == "GUN STORE")
	_check(signs.size() == 1 and (signs[0] as Label3D).global_position.distance_to(Shop.counter()) < 16.0, "the city has a gun store")
	_check(not CityLayout.block_kind(CityLayout.GUN_STORE) in ["park", "road"], "the store has its own block")
	var spot: Vector3 = mine.pos
	mine.cash = 10000
	Game.buy("ak")
	_check(not Weapons.owned(mine).has("ak") and int(mine.cash) == 10000, "nothing is sold away from the store")
	mine.pos = Shop.counter()
	Game.buy("ak")
	_check(not Weapons.owned(mine).has("ak") and int(mine.cash) == 10000, "the AK costs more than we have")
	mine.cash = 20000
	Game.buy("ak")
	_check(Weapons.owned(mine) == ["pistol", "ak"] and int(mine.cash) == 20000 - Weapons.gun("ak").price,
			"the AK is bought for $%d" % Weapons.gun("ak").price)
	Game.buy("ak")
	_check(int(mine.cash) == 20000 - Weapons.gun("ak").price, "a gun is only bought once")
	Game.buy("armor")
	_check(int(mine.armor) == Weapons.MAX_ARMOR, "armour is bought")
	var accounts := ServerAccounts.new()
	accounts.load_file("user://_test_accounts.json")
	accounts.create("Buyer", "a".repeat(64))
	accounts.set_belongings("Buyer", 123, ["ak", "nonsense", "pistol"])
	var again := ServerAccounts.new()
	again.load_file("user://_test_accounts.json")
	_check(again.get_record("Buyer").get("guns") == ["ak"] and int(again.get_record("Buyer").cash) == 123,
			"bought guns are saved with the player")
	DirAccess.remove_absolute(ProjectSettings.globalize_path("user://_test_accounts.json"))
	mine.pos = spot

	# Q: pistol (already out) -> AK -> away.
	city._toggle_gun()
	await _frames(10)
	_check(me.armed and Game.current_gun() == "ak" and me.gun_kind == "ak", "Q switches to the AK")
	_check(me._pose.kind == "ak", "the AK is held as a rifle")
	_check(Game.ammo == int(Weapons.gun("ak").mag), "the AK has a %d round magazine" % Weapons.gun("ak").mag)
	await _frames(30)
	var sk := me.model.skeleton
	var keys := HumanModel._bone_keys(sk)
	await sk.skeleton_updated  # bone poses with the hands' modifier applied
	var palm := func(s: String) -> Vector3:
		var g := sk.get_bone_global_pose(sk.find_bone(keys["hand_" + s]))
		return sk.global_transform * (g.origin + g.basis.orthonormalized() * (me._pose._hand[s][1] as Vector3))
	var hand_r: Vector3 = palm.call("r")
	var hand_l: Vector3 = palm.call("l")
	var grip: Vector3 = me._gun.global_transform * Props.SOCKETS.ak.grip
	var support: Vector3 = me._gun.global_transform * Props.SOCKETS.ak.support
	_check(hand_r.distance_to(grip) < 0.15, "the right hand holds the AK's grip (%.2f m)" % hand_r.distance_to(grip))
	_check(hand_l.distance_to(support) < 0.15, "the left hand holds the handguard (%.2f m)" % hand_l.distance_to(support))
	var barrel := -me._gun.global_basis.z.normalized()
	var body_fwd := Vector3(sin(me._facing), 0, cos(me._facing))
	var off := Vector3(barrel.x, 0, barrel.z).normalized().angle_to(body_fwd)
	var aim_off := Vector3(me._pose.aim_dir.x, 0, me._pose.aim_dir.z).normalized().angle_to(body_fwd)
	_check(barrel.dot(me._pose.aim_dir.normalized()) > 0.9 or (aim_off > AimPose.AIM_YAW_MAX and absf(off - AimPose.AIM_YAW_MAX) < 0.1),
			"the AK points where we aim, as far round as the arms allow (%.2f)" % barrel.dot(me._pose.aim_dir.normalized()))

	# The AK hits for its own damage; armour soaks before health.
	Net.players[997].merge({"armor": 0, "down": false, "hp": Weapons.MAX_HEALTH}, true)
	Game._down.erase(997)
	var hp_before := int(Net.players[997].hp)
	shoot.call()
	_check(int(Net.players[997].hp) == hp_before - int(Weapons.gun("ak").damage), "an AK hit takes %d health" % Weapons.gun("ak").damage)
	_check(Game.ammo == int(Weapons.gun("ak").mag) - 1, "the AK uses its own magazine")
	var hp_mine := int(mine.hp)
	Game._damage(Net.local_id, 30, 997)
	_check(int(mine.hp) == hp_mine and int(mine.armor) == Weapons.MAX_ARMOR - 30, "armour takes the damage first")
	Game._damage(Net.local_id, 30, 997)
	_check(int(mine.armor) == 0 and int(mine.hp) == hp_mine - 10, "what armour can't hold hurts")

	city._toggle_gun()
	await _frames(3)
	_check(not me.armed, "Q again puts the gun away")
	city._toggle_gun()
	await _frames(3)
	_check(me.armed and Game.current_gun() == "pistol", "and the next Q draws the pistol")
	Game._guns.erase(Net.local_id)
	mine.hp = Weapons.MAX_HEALTH


## Chat and clans in practice mode (this device is the server).
func _check_social() -> void:
	var city := get_tree().current_scene
	var me: CityPlayer = city.local_player
	var log_box := city.find_child("ChatLog", true, false) as VBoxContainer
	var last_line := func() -> String:
		return (log_box.get_child(log_box.get_child_count() - 1) as Label).text if log_box.get_child_count() > 0 else ""
	Social.save_path = "user://test_clans.json"
	DirAccess.remove_absolute(ProjectSettings.globalize_path(Social.save_path))
	Social.load_clans()
	var my_name: String = Net.players[Net.local_id].name

	Social.send_chat("  hello \n  city ")
	await _frames(2)
	_check(last_line.call() == "%s: hello city" % my_name, "chat lines are cleaned and shown (%s)" % last_line.call())
	_check(me.find_child("ChatBubble", false, false) == null, "our own line stays in the chat box")
	for i in 6:
		Social.send_chat("spam %d" % i)
	_check(last_line.call() == "You are talking too fast.", "talking too fast is stopped")
	Social._chat_budget.clear()
	Social.send_chat("/c anyone?")
	_check(last_line.call() == "Join a clan to use clan chat.", "clan chat needs a clan")
	_check(Social.check_new_clan("Gold Diggers", "g!", Social.clans) != "", "bad tags are refused")
	_check(Social.check_new_clan("ab", "GD", Social.clans) != "", "too short clan names are refused")

	# Make a clan from the clan window.
	city._open_clans()
	await _frames(2)
	_type("ClanNameField", "Gold Diggers")
	_type("ClanTagField", "gd")
	_press("CreateClanButton")
	await _frames(2)
	_check(Social.clans.has("GD") and Social.tag_of(Net.local_id) == "GD", "we founded the clan [GD]")
	_check(_node("MyClanTitle") != null and (_node("MyClanTitle") as Label).text == "[GD] Gold Diggers", "the clan window shows our clan")
	_check(Social.display_name(Net.players[Net.local_id]) == "[GD] " + my_name, "our name carries the clan tag")
	_check(FileAccess.get_file_as_string(Social.save_path).contains("Gold Diggers"), "the server saves the clans")
	Social._chat_budget.clear()
	Social.send_chat("/c hi team")
	_check(last_line.call() == "(clan) [GD] %s: hi team" % my_name, "clan chat reaches the clan")
	_check(Social.check_new_clan("Other", "GD", Social.clans) == "That tag is taken.", "tags are unique")

	# A friend joins, the clan stashes gold, the leader removes them.
	Net.players[997] = {"name": "Buddy", "look": Characters.sanitize({}), "pos": me.global_position + Vector3(3, 0, 0),
			"yaw": 0.0, "anim": 0, "role": "robber", "bags": 0, "wanted": false, "jailed": false, "cash": 0, "car": -1, "clan": ""}
	Net.player_added.emit(997)
	await _frames(2)
	Social._join(997, "gd")
	_check(Social.clans.GD.members.size() == 2 and Social.tag_of(997) == "GD", "another player joins the clan")
	await _frames(2)
	var buddy := city.get_node_or_null("Players/Player_997") as CityPlayer
	_check(buddy != null and (buddy.find_children("*", "Label3D", false, false)[0] as Label3D).text.contains("[GD] Buddy"),
			"clan mates show the tag over their heads")
	Social._chat_budget.clear()
	Social._chat(997, "meet at the bank")
	var bubble := buddy.find_child("ChatBubble", false, false) as Label3D if buddy else null
	_check(bubble != null and bubble.visible and bubble.text == "meet at the bank", "another player's line shows over their head")
	Social.add_clan_cash(997, 2 * Heist.BAG_VALUE)
	_check(int(Social.clans.GD.cash) == 2 * Heist.BAG_VALUE, "gold stashed by a member counts for the clan")
	Social.kick("Buddy")
	_check(Social.clans.GD.members.size() == 1 and Social.tag_of(997) == "", "the leader can remove a member")
	Net._remove_player(997)

	# The clans survive a server restart.
	Social.reset()
	Social.load_clans()
	_check(Social.clans.has("GD") and int(Social.clans.GD.cash) == 2 * Heist.BAG_VALUE, "clans load back after a restart")
	Social.leave_clan()
	await _frames(2)
	_check(Social.clans.is_empty() and Social.tag_of(Net.local_id) == "", "the last member leaving closes the clan")
	_check(_node("CreateClanButton") != null, "the window offers to make a clan again")
	var refused := [""]
	var on_refused := func(why: String) -> void: refused[0] = why
	Social.clan_refused.connect(on_refused)
	Net.players[Net.local_id].guest = true
	Social.create_clan("Guest Gang", "GG")
	_check(refused[0].begins_with("Sign in") and not Social.clans.has("GG"), "guests can't make clans")
	Net.players[Net.local_id].guest = false
	Social.clan_refused.disconnect(on_refused)

	# Our record on this (practice) server: the heist and the arrest count.
	var rec := Net.accounts.get_record(my_name)
	_check(rec.get("key", "") == Account.online_key and ServerAccounts.valid_key(Account.online_key), "the server knows us by our online key")
	_check(int(rec.get("stashed", 0)) == 2 * Heist.BAG_VALUE and int(rec.get("heists", 0)) == 1 and int(rec.get("arrests", 0)) == 1,
			"the server keeps our record (%s)" % rec)
	_check(int(rec.get("cash", -1)) == int(Net.players[Net.local_id].cash), "the server keeps our city cash")
	_press("Tab_players")
	await _frames(2)
	var top := _node("TopPlayers") as GridContainer
	_check(top != null and (top.get_child(4) as Label).text == "1.  " + my_name, "top players lists us first")
	_check(ServerAccounts.proof(Account.online_key, "abc") != ServerAccounts.proof(Account.online_key, "abd"),
			"each challenge needs a new answer")
	_check(Account.make_online_key("Mojo", "secret123") == Account.make_online_key("mojo", "secret123"),
			"the online key is the same on every device")
	(_node("ClanDialog") as ClanDialog).close()
	DirAccess.remove_absolute(ProjectSettings.globalize_path(Social.save_path))
	Social.save_path = "user://clans.json"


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
