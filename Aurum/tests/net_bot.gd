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


func _ready() -> void:
	var args := OS.get_cmdline_user_args()
	var port := int(_arg(args, "--port", str(Net.DEFAULT_PORT)))
	_out = _arg(args, "--out", "user://net_bot_seen.json")
	_seconds = float(_arg(args, "--seconds", "8"))
	# Never touch the real save: set who we are directly.
	Account.display_name = "RoboBot"
	Account.character = {"gender": "female", "base": "sophia", "height": 0.95}
	var role := _arg(args, "--role", "")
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
		get_tree().quit(2))
	Net.join("127.0.0.1", port)


func _physics_process(delta: float) -> void:
	if not Net.players.has(Net.local_id):
		return
	_t += delta
	_age += delta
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
