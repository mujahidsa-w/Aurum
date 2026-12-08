extends Node
## A pretend player for the network test: joins a server, walks in a circle,
## writes down where it sees the other players, and leaves after a while.
##
## godot --headless --path . res://tests/net_bot.tscn -- --port N --out FILE --seconds S

var _out: String = ""
var _seconds: float = 8.0
var _t: float = 0.0
var _age: float = 0.0
var _centre := Vector3.ZERO
var _write: float = 0.0
var _drive: bool = false
var _heard: String = ""
var _car: int = -1
var _car_pos := Vector3.ZERO
var _car_yaw: float = 0.0


func _ready() -> void:
	var args := OS.get_cmdline_user_args()
	var port := int(_arg(args, "--port", str(Net.DEFAULT_PORT)))
	_out = _arg(args, "--out", "user://net_bot_seen.json")
	_seconds = float(_arg(args, "--seconds", "8"))
	# Never touch the real save: set who we are directly.
	Account.display_name = _arg(args, "--name", "RoboBot")
	# Signed in unless --guest; --key picks which password it "knows".
	Account.online_key = "" if args.has("--guest") else _arg(args, "--key", "robo-secret").sha256_text()
	Account.character = {"gender": "female", "base": "sophia", "height": 0.95}
	var role := _arg(args, "--role", "")
	_drive = args.has("--drive")
	var social := args.has("--social")
	Social.message.connect(func(from_id: int, from_name: String, text: String, kind: String) -> void:
		if kind == "chat" and from_id != Net.local_id:
			_heard = "%s: %s" % [from_name, text])
	if social:
		Net.joined.connect(func() -> void:
			await get_tree().create_timer(1.0).timeout
			Social.create_clan("Robo Crew", "ROBO"))
		# Say hello once somebody else is here to read it.
		Net.player_added.connect(func(_id: int) -> void:
			await get_tree().create_timer(1.5).timeout
			Social.send_chat("hello from the bot"), CONNECT_ONE_SHOT)
	Net.joined.connect(func() -> void:
		_centre = Net.players[Net.local_id].pos
		print("BOT joined as ", Net.local_id)
		if role != "":
			Game.request_role(role))
	# The server moves us when we take a side: walk our circle there.
	Game.teleported.connect(func(pos: Vector3) -> void:
		_centre = pos
		_t = 0.0)
	Net.join_failed.connect(func(r: String) -> void:
		print("BOT failed: ", r)
		var f := FileAccess.open(_out, FileAccess.WRITE)
		f.store_string(JSON.stringify({"failed": r}))
		f.close()
		get_tree().quit(2))
	Net.join("127.0.0.1", port)


func _physics_process(delta: float) -> void:
	if not Net.players.has(Net.local_id):
		return
	_t += delta
	_age += delta
	var me: Dictionary = Net.players[Net.local_id]
	if _drive and _car < 0 and str(me.role) != "" and _age > 2.0:
		# Walk up to the getaway car's door and get in.
		var door := Vehicles.exit_point(Game.cars[3])
		var pos: Vector3 = me.pos
		var step := door - pos
		step.y = 0.0
		if step.length() > 0.4:
			Net.update_local_state(pos + step.limit_length(4.0 * delta), 0.0, Net.Anim.WALK, delta)
			return
		_car = 3
		_car_pos = Game.cars[_car].pos
		_car_yaw = Game.cars[_car].yaw
		await get_tree().create_timer(0.3).timeout
		Game.start_action()
		return
	if _car >= 0 and int(me.get("car", -1)) == _car:
		# Drive slowly along the street the car is parked on.
		_car_pos += Vector3(sin(_car_yaw), 0, cos(_car_yaw)) * 6.0 * delta
		Net.update_local_car(_car, _car_pos, _car_yaw, 6.0, 0.0, delta)
	elif _car < 0:
		var pos := _centre + Vector3(cos(_t) * 3.0, 0, sin(_t) * 3.0)
		Net.update_local_state(pos, _t, Net.Anim.WALK, delta)
	_write -= delta
	if _write <= 0.0:
		_write = 0.2
		var seen := {}
		for id in Net.players:
			if id != Net.local_id:
				var p: Dictionary = Net.players[id]
				seen[str(id)] = {"name": p.name, "x": p.pos.x, "z": p.pos.z, "base": p.look.base}
		seen["heard"] = _heard
		var f := FileAccess.open(_out, FileAccess.WRITE)
		f.store_string(JSON.stringify(seen))
		f.close()
	if _age > _seconds:
		print("BOT leaving")
		Net.leave()
		set_physics_process(false)
		await get_tree().create_timer(0.5).timeout
		get_tree().quit(0)


static func _arg(args: PackedStringArray, key: String, default: String) -> String:
	var i := args.find(key)
	return args[i + 1] if i >= 0 and i + 1 < args.size() else default
