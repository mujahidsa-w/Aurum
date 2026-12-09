extends Node
## Online play. One server holds the truth about who is in the city; every
## player sends their own movement to it and receives everyone else's.
##
## All messages go through this autoload (always at /root/Net), so they work
## whatever scene each computer is showing. The server is either a player who
## hosts (listen server) or a dedicated server started with:
##   godot --headless --path . -- --server [--port 24680]

signal joined                      ## our hello was accepted; players is filled
signal join_failed(reason: String) ## could not connect or was turned away
signal disconnected(reason: String)
signal player_added(id: int)
signal player_removed(id: int)

## Bumped whenever messages change, so old builds are turned away politely.
const PROTOCOL := 6
const DEFAULT_PORT := 24680
const MAX_PLAYERS := 8            ## a full city: more get "The server is full."
const SEND_RATE := 20.0            ## state messages per second, each way
const MAX_SPEED := 9.0             ## m/s, a little above sprinting
const CONNECT_TIMEOUT := 8.0

enum Anim { IDLE, WALK, RUN, DANCE }
const ARMED := 8                   ## added to the anim number while holding a gun

## peer id -> {"name", "look", "pos": Vector3, "yaw": float, "anim": int}
var players: Dictionary = {}
var local_id: int = 0
var dedicated: bool = false
var address: String = ""
var port: int = DEFAULT_PORT

var _send_timer: float = 0.0
var _hello_sent: bool = false
var _connecting: float = -1.0
var _last_state_time := {}         ## peer id -> ticks msec of last accepted state
var _pending := {}                 ## server: peer id -> hello waiting for its proof
const PROOF_TIMEOUT := 10000       ## msec to answer the challenge

## Server: the players this server knows (names, keys, saved cash and record).
var accounts := ServerAccounts.new()
## Where a dedicated server keeps them (`--accounts <file>`).
var accounts_path: String = "user://server_accounts.json"

signal top_received(list: Array)   ## the server's best players, when asked


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	multiplayer.peer_connected.connect(_on_peer_connected)
	multiplayer.peer_disconnected.connect(_on_peer_disconnected)
	multiplayer.connected_to_server.connect(_on_connected)
	multiplayer.connection_failed.connect(_on_connection_failed)
	multiplayer.server_disconnected.connect(_on_server_disconnected)


func is_online() -> bool:
	return multiplayer.multiplayer_peer != null \
			and not multiplayer.multiplayer_peer is OfflineMultiplayerPeer \
			and multiplayer.multiplayer_peer.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTED


func is_server() -> bool:
	return is_online() and multiplayer.is_server()


# --- Starting and stopping ---------------------------------------------------

## Host a city on this device and play in it. Returns "" or an error.
func host(on_port: int = DEFAULT_PORT) -> String:
	leave()
	var peer := ENetMultiplayerPeer.new()
	var err := peer.create_server(on_port, MAX_PLAYERS)
	if err != OK:
		return "Could not open port %d (is another server running?)" % on_port
	multiplayer.multiplayer_peer = peer
	port = on_port
	address = ""
	local_id = 1
	Social.load_clans()
	_add_player(1, _own_entry())
	_hello_sent = true
	joined.emit.call_deferred()
	return ""


## Server with no player of its own (for a PC or cloud machine).
func start_dedicated(on_port: int = DEFAULT_PORT) -> String:
	leave()
	var peer := ENetMultiplayerPeer.new()
	if peer.create_server(on_port, MAX_PLAYERS) != OK:
		return "Could not open port %d" % on_port
	multiplayer.multiplayer_peer = peer
	dedicated = true
	port = on_port
	local_id = 1
	accounts.load_file(accounts_path)
	Social.load_clans()
	print("Aurum server listening on port %d" % on_port)
	return ""


## Play alone without any connection (practice, and tests).
func play_offline() -> void:
	leave()
	local_id = 1
	Social.load_clans()
	_add_player(1, _own_entry())
	joined.emit.call_deferred()


## This device's address on the local network, for friends to join.
func lan_address() -> String:
	for ip in IP.get_local_addresses():
		if ip.begins_with("192.168.") or ip.begins_with("10.") or ip.begins_with("172."):
			return ip
	return ""


## Connect to a server. Wait for `joined` or `join_failed`.
func join(to_address: String, on_port: int = DEFAULT_PORT) -> String:
	leave()
	to_address = to_address.strip_edges()
	if to_address == "":
		return "Enter the server address."
	# "host:port" (a tunnel or a server on another port); IPv6 needs [brackets].
	var colon := to_address.rfind(":")
	if colon > 0 and (to_address.count(":") == 1 or to_address.begins_with("[")):
		var p := to_address.substr(colon + 1)
		if not p.is_valid_int() or int(p) < 1 or int(p) > 65535:
			return "The port after ':' must be a number."
		on_port = int(p)
		to_address = to_address.left(colon).trim_prefix("[").trim_suffix("]")
	var peer := ENetMultiplayerPeer.new()
	if peer.create_client(to_address, on_port) != OK:
		return "Could not reach %s" % to_address
	multiplayer.multiplayer_peer = peer
	address = to_address
	port = on_port
	_connecting = CONNECT_TIMEOUT
	return ""


func leave() -> void:
	if multiplayer.multiplayer_peer and not multiplayer.multiplayer_peer is OfflineMultiplayerPeer:
		multiplayer.multiplayer_peer.close()
	multiplayer.multiplayer_peer = OfflineMultiplayerPeer.new()
	players.clear()
	_last_state_time.clear()
	_pending.clear()
	Game.reset()
	Social.reset()
	local_id = 0
	dedicated = false
	_hello_sent = false
	_connecting = -1.0


# --- Our own player ----------------------------------------------------------

## The city calls this every physics frame with our player's state; it is
## sent to the server at SEND_RATE.
func update_local_state(pos: Vector3, yaw: float, anim: int, delta: float) -> void:
	if not players.has(local_id):
		return
	var me: Dictionary = players[local_id]
	me.pos = pos
	me.yaw = yaw
	me.anim = anim
	if not _send_due(delta):
		return
	if is_server():
		_broadcast_snapshot()
	elif is_online():
		_state.rpc_id(1, pos, yaw, anim)


## Same as update_local_state, while we drive car `car`: the car's state goes
## to the server and our player rides along with it.
func update_local_car(car: int, pos: Vector3, yaw: float, speed: float, steer: float, delta: float) -> void:
	if not players.has(local_id) or car < 0 or car >= Game.cars.size():
		return
	var c: Dictionary = Game.cars[car]
	if int(c.driver) != local_id:
		return
	c.pos = pos
	c.yaw = yaw
	c.speed = speed
	c.steer = steer
	players[local_id].pos = pos
	if not _send_due(delta):
		return
	if is_server():
		_broadcast_snapshot()
	elif is_online():
		_car_state.rpc_id(1, car, pos, yaw, speed, steer)


func _send_due(delta: float) -> bool:
	_send_timer -= delta
	if _send_timer > 0.0:
		return false
	_send_timer = 1.0 / SEND_RATE
	return true


func _process(delta: float) -> void:
	if _connecting > 0.0:
		_connecting -= delta
		if _connecting <= 0.0:
			leave()
			join_failed.emit("The server did not answer.")
	# Hellos that never answered their challenge.
	if is_server() and not _pending.is_empty():
		var now := Time.get_ticks_msec()
		for id in _pending.keys():
			if now - int(_pending[id].since) > PROOF_TIMEOUT:
				_turn_away(id, "Signing in took too long.")
	# A dedicated server has no player of its own to drive the snapshots.
	if dedicated and is_server():
		_send_timer -= delta
		if _send_timer <= 0.0:
			_send_timer = 1.0 / SEND_RATE
			_broadcast_snapshot()


# --- Connection events -------------------------------------------------------

func _on_connected() -> void:
	_connecting = -1.0
	local_id = multiplayer.get_unique_id()
	_hello.rpc_id(1, PROTOCOL, Account.display_name, Account.character, Account.online_key == "")
	_hello_sent = true


func _on_connection_failed() -> void:
	leave()
	join_failed.emit("Could not connect to the server.")


func _on_server_disconnected() -> void:
	leave()
	disconnected.emit("The server closed.")


func _on_peer_connected(_id: int) -> void:
	pass  # nothing until the peer says hello


func _on_peer_disconnected(id: int) -> void:
	_pending.erase(id)
	if not multiplayer.is_server() or not players.has(id):
		return
	_remove_player(id)
	_player_left.rpc(id)


# --- Messages ----------------------------------------------------------------

## Client -> server, once: who I am. The server checks everything, then
## asks a signed-in player to prove the name is theirs (see ServerAccounts).
@rpc("any_peer", "call_remote", "reliable")
func _hello(protocol: int, player_name: String, look: Dictionary, guest: bool) -> void:
	if not multiplayer.is_server():
		return
	var id := multiplayer.get_remote_sender_id()
	if players.has(id) or _pending.has(id):
		return
	if protocol != PROTOCOL:
		_turn_away(id, "Update the game to play on this server.")
		return
	if players.size() + _pending.size() >= MAX_PLAYERS:
		_turn_away(id, "The server is full.")
		return
	var clean_name := player_name.strip_edges().left(Account.MAX_NAME)
	if Account.validate_name(clean_name) != "":
		clean_name = "Player%d" % (id % 10000)
	if _name_in_use(clean_name):
		_turn_away(id, "Someone called %s is already in this city." % clean_name)
		return
	var pend := {"name": clean_name, "look": look, "guest": guest, "since": Time.get_ticks_msec()}
	if guest:
		if accounts.has(clean_name):
			_turn_away(id, "%s belongs to a player on this server. Sign in to use that name." % clean_name)
			return
		_accept(id, pend)
	elif accounts.has(clean_name):
		pend.nonce = ServerAccounts.challenge()
		_pending[id] = pend
		_challenge.rpc_id(id, pend.nonce)
	else:
		_pending[id] = pend
		_claim_request.rpc_id(id)


## Server -> client: prove you are this player.
@rpc("authority", "call_remote", "reliable")
func _challenge(nonce: String) -> void:
	_proof.rpc_id(1, ServerAccounts.proof(Account.online_key, nonce))


## Server -> client: first visit here; send the key to remember you by.
@rpc("authority", "call_remote", "reliable")
func _claim_request() -> void:
	_claim.rpc_id(1, Account.online_key)


@rpc("any_peer", "call_remote", "reliable")
func _proof(answer: String) -> void:
	var id := multiplayer.get_remote_sender_id()
	if not multiplayer.is_server() or not _pending.has(id) or not _pending[id].has("nonce"):
		return
	var pend: Dictionary = _pending[id]
	_pending.erase(id)
	if not accounts.check_proof(pend.name, pend.nonce, answer):
		_turn_away(id, "Wrong password for %s on this server." % pend.name)
		return
	_accept(id, pend)


@rpc("any_peer", "call_remote", "reliable")
func _claim(key: String) -> void:
	var id := multiplayer.get_remote_sender_id()
	if not multiplayer.is_server() or not _pending.has(id) or _pending[id].has("nonce"):
		return
	var pend: Dictionary = _pending[id]
	_pending.erase(id)
	if accounts.has(pend.name) or not ServerAccounts.valid_key(key):
		_turn_away(id, "Could not sign you in. Try again.")
		return
	accounts.create(pend.name, key)
	_accept(id, pend)


## The player is who they say: into the city, with their saved cash.
func _accept(id: int, pend: Dictionary) -> void:
	var rec := {} if pend.guest else accounts.get_record(pend.name)
	accounts.touch(pend.name)
	_add_player(id, {"name": pend.name, "look": pend.look if pend.look is Dictionary else {},
			"guest": pend.guest, "cash": int(rec.get("cash", 0)), "guns": rec.get("guns", [])})
	# Tell the newcomer about everyone, and everyone about the newcomer.
	_welcome.rpc_id(id, players)
	for other in players:
		if other != id and other != 1:
			_player_joined.rpc_id(other, id, _public(players[id]))
	player_added.emit(id)


func _turn_away(id: int, reason: String) -> void:
	_pending.erase(id)
	_refuse.rpc_id(id, reason)
	_kick_later(id)


func _name_in_use(player_name: String) -> bool:
	var low := player_name.to_lower()
	for id in players:
		if str(players[id].name).to_lower() == low:
			return true
	for id in _pending:
		if str(_pending[id].name).to_lower() == low:
			return true
	return false


@rpc("authority", "call_remote", "reliable")
func _welcome(all: Dictionary) -> void:
	players.clear()
	for id in all:
		_add_player(int(id), all[id])
	joined.emit()


@rpc("authority", "call_remote", "reliable")
func _refuse(reason: String) -> void:
	leave()
	join_failed.emit(reason)


@rpc("authority", "call_remote", "reliable")
func _player_joined(id: int, info: Dictionary) -> void:
	_add_player(id, info)
	player_added.emit(id)


@rpc("authority", "call_remote", "reliable")
func _player_left(id: int) -> void:
	_remove_player(id)


## Client -> server: where my player is now.
@rpc("any_peer", "call_remote", "unreliable_ordered")
func _state(pos: Vector3, yaw: float, anim: int) -> void:
	if not multiplayer.is_server():
		return
	var id := multiplayer.get_remote_sender_id()
	if not players.has(id) or not pos.is_finite() or not is_finite(yaw):
		return
	var p: Dictionary = players[id]
	if int(p.get("car", -1)) >= 0 or p.get("down", false):
		return  # driving (the car reports for us), or shot down and can't move
	var now := Time.get_ticks_msec()
	var dt := maxf((now - int(_last_state_time.get(id, now - 1000))) / 1000.0, 0.05)
	# Refuse impossible jumps: keep the last good spot. The clock only moves
	# on accepted reports, so someone who lags or is held back is never stuck.
	var moved := Vector2(pos.x - p.pos.x, pos.z - p.pos.z).length()
	if moved > MAX_SPEED * dt + 1.0:
		return
	_last_state_time[id] = now
	p.pos = pos
	p.yaw = wrapf(yaw, -PI, PI)
	p.anim = clampi(anim & 7, 0, Anim.size() - 1) | (anim & ARMED)


## Client -> server: where the car I drive is now.
@rpc("any_peer", "call_remote", "unreliable_ordered")
func _car_state(car: int, pos: Vector3, yaw: float, speed: float, steer: float) -> void:
	if not multiplayer.is_server():
		return
	var id := multiplayer.get_remote_sender_id()
	if not players.has(id) or car < 0 or car >= Game.cars.size():
		return
	var c: Dictionary = Game.cars[car]
	if int(c.driver) != id or not pos.is_finite() or not is_finite(yaw) or not is_finite(speed) or not is_finite(steer):
		return
	var now := Time.get_ticks_msec()
	var dt := maxf((now - int(_last_state_time.get(id, now - 1000))) / 1000.0, 0.05)
	var moved := Vector2(pos.x - c.pos.x, pos.z - c.pos.z).length()
	if moved > Vehicles.MAX_SPEED * dt + 1.5:
		return
	_last_state_time[id] = now
	c.pos = pos
	c.yaw = wrapf(yaw, -PI, PI)
	c.speed = clampf(speed, -Vehicles.MAX_SPEED, Vehicles.MAX_SPEED)
	c.steer = clampf(steer, -1.0, 1.0)
	players[id].pos = pos


## Server -> clients: everyone's state, several times a second, and the cars
## being driven (parked ones do not move).
@rpc("authority", "call_remote", "unreliable_ordered")
func _snapshot(ids: PackedInt32Array, data: PackedFloat32Array, car_ids: PackedInt32Array, car_data: PackedFloat32Array) -> void:
	for i in car_ids.size():
		var car := car_ids[i]
		if car < 0 or car >= Game.cars.size() or int(Game.cars[car].driver) == local_id:
			continue
		var c: Dictionary = Game.cars[car]
		c.pos = Vector3(car_data[i * 6], car_data[i * 6 + 1], car_data[i * 6 + 2])
		c.yaw = car_data[i * 6 + 3]
		c.speed = car_data[i * 6 + 4]
		c.steer = car_data[i * 6 + 5]
	for i in ids.size():
		var id := ids[i]
		if id == local_id or not players.has(id):
			continue
		var p: Dictionary = players[id]
		p.pos = Vector3(data[i * 5], data[i * 5 + 1], data[i * 5 + 2])
		p.yaw = data[i * 5 + 3]
		p.anim = int(data[i * 5 + 4])


func _broadcast_snapshot() -> void:
	if players.size() < 2 and not dedicated:
		return
	var ids := PackedInt32Array()
	var data := PackedFloat32Array()
	for id in players:
		var p: Dictionary = players[id]
		ids.append(id)
		data.append_array([p.pos.x, p.pos.y, p.pos.z, p.yaw, float(p.anim)])
	var car_ids := PackedInt32Array()
	var car_data := PackedFloat32Array()
	for i in Game.cars.size():
		var c: Dictionary = Game.cars[i]
		if int(c.driver) != 0:
			car_ids.append(i)
			car_data.append_array([c.pos.x, c.pos.y, c.pos.z, c.yaw, c.speed, c.steer])
	_snapshot.rpc(ids, data, car_ids, car_data)


# --- Helpers -----------------------------------------------------------------

func _add_player(id: int, info: Dictionary) -> void:
	var spawn := CityLayout.spawn_point(id)
	players[id] = {
		"name": str(info.get("name", "Player")),
		"look": Characters.sanitize(info.get("look", {}) if info.get("look") is Dictionary else {}),
		"pos": info.get("pos", spawn.origin) if info.get("pos") is Vector3 else spawn.origin,
		"yaw": float(info.get("yaw", spawn.basis.get_euler().y)),
		"anim": int(info.get("anim", Anim.IDLE)),
		# Heist state; only the server changes it (see the Game autoload).
		"role": str(info.get("role", "")),
		"bags": int(info.get("bags", 0)),
		"wanted": bool(info.get("wanted", false)),
		"jailed": bool(info.get("jailed", false)),
		"cash": int(info.get("cash", 0)),
		"car": int(info.get("car", -1)),     ## car being driven, -1 on foot
		"clan": str(info.get("clan", "")),   ## clan tag, "" for none (see Social)
		"guest": bool(info.get("guest", false)),  ## not signed in: nothing is kept
		"hp": int(info.get("hp", Weapons.MAX_HEALTH)),
		"down": bool(info.get("down", false)),    ## shot down: can't move (see Weapons)
		"guns": Weapons.owned({"guns": info.get("guns", [])}),  ## guns owned (see Shop)
		"gun": str(info.get("gun", "pistol")) if Weapons.GUNS.has(str(info.get("gun", ""))) else "pistol",
		"armor": clampi(int(info.get("armor", 0)), 0, Weapons.MAX_ARMOR),
	}
	# The server knows the clans: a returning member gets their tag back.
	if players[id].clan == "" and multiplayer.is_server():
		players[id].clan = Social.clan_for_name(players[id].name)


## Our own entry when this device is the server (hosting or practice): we
## trust ourselves, and keep our record in this device's server file.
func _own_entry() -> Dictionary:
	accounts.load_file(accounts_path)
	var entry := {"name": Account.display_name, "look": Account.character, "guest": Account.online_key == ""}
	if not entry.guest:
		var rec := accounts.get_record(Account.display_name)
		if rec.is_empty():
			rec = accounts.create(Account.display_name, Account.online_key)
		entry.cash = int(rec.cash)
		entry.guns = rec.get("guns", [])
	return entry


## Server: keep a player's city cash, and add to their record.
func save_progress(id: int, stat: String = "", amount: int = 0) -> void:
	var p: Dictionary = players.get(id, {})
	if p.is_empty() or p.get("guest", false) or not accounts.has(p.name):
		return
	if stat != "":
		accounts.add_stat(p.name, stat, amount)
	accounts.set_belongings(p.name, int(p.cash), p.get("guns", []))


## Ask the server for its best players (answer: top_received).
func request_top() -> void:
	if multiplayer.is_server():
		top_received.emit(accounts.top())
	elif is_online():
		_rpc_top_request.rpc_id(1)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_top_request() -> void:
	if multiplayer.is_server():
		_rpc_top.rpc_id(multiplayer.get_remote_sender_id(), accounts.top())


@rpc("authority", "call_remote", "reliable")
func _rpc_top(list: Array) -> void:
	top_received.emit(list)


func _remove_player(id: int) -> void:
	players.erase(id)
	_last_state_time.erase(id)
	player_removed.emit(id)


func _public(p: Dictionary) -> Dictionary:
	var out := p.duplicate()
	return out


## After the server moves a player itself (teleport), accept their next
## position report as fresh instead of as an impossible jump.
func moved_by_server(id: int, pos: Vector3) -> void:
	if players.has(id):
		players[id].pos = pos
	_last_state_time[id] = Time.get_ticks_msec()


func _kick_later(id: int) -> void:
	await get_tree().create_timer(0.5).timeout
	if multiplayer.multiplayer_peer is ENetMultiplayerPeer:
		(multiplayer.multiplayer_peer as ENetMultiplayerPeer).disconnect_peer(id)
