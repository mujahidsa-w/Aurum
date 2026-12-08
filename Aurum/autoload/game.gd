extends Node
## Cops and robbers, run by the server. Players only ask ("I want to be a
## cop", "I'm holding E"); the server checks the rules in Heist, decides, and
## tells everyone. In practice mode this device is the server.

signal vault_changed
signal player_changed(id: int)
signal event(text: String, kind: String)      ## shown to everyone: alarm, arrest...
signal action_changed                          ## our own held action began or ended
signal teleported(pos: Vector3)                ## the server moved our player
signal role_refused(reason: String)
signal car_changed(car: int)                   ## someone got in or out
signal cars_reset                              ## every car was replaced (joining)
signal notice(text: String)                    ## a short message just for us

## Shared vault state: {"state": Heist.Vault, "gold": int, "cracker": peer id}
var vault := {"state": Heist.Vault.CLOSED, "gold": Heist.GOLD_MAX, "cracker": 0}
## Our own action while the server lets us hold it: {"kind", "time", "start"}
var my_action := {}
## When our jail time ends (local msec), for the countdown.
var jail_end_ms: int = 0
## Every car: {"kind", "pos", "yaw", "speed", "steer", "driver": peer id or 0}.
var cars: Array = Vehicles.initial_state()

var _actions := {}        ## server: peer id -> {"kind", "target", "elapsed"}
var _jail := {}           ## server: peer id -> seconds left
var _restock: float = 0.0


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	Net.player_added.connect(_on_player_added)
	Net.player_removed.connect(_on_player_removed)


## True where the rules are decided: the host, a dedicated server, or practice.
func is_authority() -> bool:
	return multiplayer.is_server() and (Net.local_id != 0 or Net.dedicated)


func reset() -> void:
	vault = {"state": Heist.Vault.CLOSED, "gold": Heist.GOLD_MAX, "cracker": 0}
	my_action = {}
	jail_end_ms = 0
	_actions.clear()
	_jail.clear()
	_restock = 0.0
	cars = Vehicles.initial_state()
	cars_reset.emit()


func alarm() -> bool:
	return vault.state != Heist.Vault.CLOSED


# --- Our requests ------------------------------------------------------------

func request_role(role: String) -> void:
	if is_authority():
		_set_role(Net.local_id, role)
	elif Net.is_online():
		_rpc_role.rpc_id(1, role)


## Hold E (or the Action button) pressed. Also gets in and out of cars.
func start_action() -> void:
	if is_authority():
		_start(Net.local_id)
	elif Net.is_online():
		_rpc_start.rpc_id(1)


## ...and released.
func stop_action() -> void:
	if is_authority():
		_stop(Net.local_id, false)
	elif Net.is_online():
		_rpc_stop.rpc_id(1)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_role(role: String) -> void:
	if is_authority():
		_set_role(multiplayer.get_remote_sender_id(), role)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_start() -> void:
	if is_authority():
		_start(multiplayer.get_remote_sender_id())


@rpc("any_peer", "call_remote", "reliable")
func _rpc_stop() -> void:
	if is_authority():
		_stop(multiplayer.get_remote_sender_id(), false)


# --- Server side -------------------------------------------------------------

func _set_role(id: int, role: String) -> void:
	var why := Heist.can_take_role(id, role, Net.players)
	if why != "":
		_tell_refused(id, why)
		return
	_exit_car(id)
	var p: Dictionary = Net.players[id]
	p.role = role
	_sync_player(id)
	_teleport(id, Heist.spawn_for(role, id))
	_broadcast_event("%s joined the %s" % [p.name, "police" if role == "cop" else "robbers"], "info")


func _start(id: int) -> void:
	var p: Dictionary = Net.players.get(id, {})
	if p.is_empty():
		return
	if int(p.get("car", -1)) >= 0:
		_exit_car(id)
		return
	var can := Heist.available(id, Net.players, vault, cars)
	if can.is_empty():
		var car := Vehicles.nearest(p, cars)
		if car >= 0:
			var why := Vehicles.can_enter(p, cars[car])
			if why == "":
				_enter_car(id, car)
			else:
				_tell_notice(id, why)
		return
	_actions[id] = {"kind": can.kind, "target": can.target, "elapsed": 0.0}
	if can.kind == "crack" and vault.state == Heist.Vault.CLOSED:
		vault.state = Heist.Vault.CRACKING
		vault.cracker = id
		Net.players[id].wanted = true
		_sync_player(id)
		_sync_vault()
		_broadcast_event("ALARM! The Aurum Bank is being robbed!", "alarm")
	_tell_action(id, can.kind, true)


func _stop(id: int, done: bool) -> void:
	if not _actions.has(id):
		return
	var kind: String = _actions[id].kind
	_actions.erase(id)
	if kind == "crack" and not done and vault.state == Heist.Vault.CRACKING and vault.cracker == id:
		vault.state = Heist.Vault.CLOSED
		vault.cracker = 0
		_sync_vault()
	_tell_action(id, kind, false)


func _process(delta: float) -> void:
	if not is_authority():
		return
	for id in _actions.keys():
		var a: Dictionary = _actions[id]
		var can := Heist.available(id, Net.players, vault, cars)
		# Walked away, got arrested, or the target escaped: the action stops.
		if can.is_empty() or can.kind != a.kind or can.target != a.target:
			_stop(id, false)
			continue
		a.elapsed += delta
		if a.elapsed >= Heist.ACTION_TIME[a.kind]:
			_stop(id, true)
			_complete(id, a.kind, a.target)

	for id in _jail.keys():
		_jail[id] -= delta
		if not Net.players.has(id):
			_jail.erase(id)
		elif _jail[id] <= 0.0:
			_jail.erase(id)
			Net.players[id].jailed = false
			_sync_player(id)
			_teleport(id, Heist.spawn_for("robber", id))
		elif not Heist.in_jail(Net.players[id].pos):
			_teleport(id, Heist.jail_center() + Vector3(0, 0.05, 0))  # no escaping

	if vault.state == Heist.Vault.EMPTY:
		_restock -= delta
		if _restock <= 0.0:
			vault = {"state": Heist.Vault.CLOSED, "gold": Heist.GOLD_MAX, "cracker": 0}
			_sync_vault()
			_broadcast_event("The bank has refilled its vault.", "info")


func _complete(id: int, kind: String, target: int) -> void:
	var p: Dictionary = Net.players[id]
	match kind:
		"crack":
			vault.state = Heist.Vault.OPEN
			vault.cracker = 0
			_sync_vault()
			_broadcast_event("The vault is open!", "alarm")
		"grab":
			p.bags += 1
			p.wanted = true
			vault.gold -= 1
			if vault.gold <= 0:
				vault.state = Heist.Vault.EMPTY
				_restock = Heist.VAULT_RESTOCK
			_sync_player(id)
			_sync_vault()
		"deliver":
			var bags: int = p.bags
			p.cash += bags * Heist.BAG_VALUE
			p.bags = 0
			p.wanted = false
			_sync_player(id)
			_reward(id, bags * Heist.COINS_PER_BAG, bags * Heist.XP_PER_BAG)
			Social.add_clan_cash(id, bags * Heist.BAG_VALUE)
			Net.save_progress(id, "stashed", bags * Heist.BAG_VALUE)
			Net.save_progress(id, "heists", 1)
			_broadcast_event("%s got away with $%s!" % [p.name, CurrencyChip.format_number(bags * Heist.BAG_VALUE)], "deliver")
		"arrest":
			_exit_car(target, false)
			var r: Dictionary = Net.players[target]
			var lost: int = r.bags
			r.bags = 0
			r.wanted = false
			r.jailed = true
			_jail[target] = Heist.JAIL_TIME
			_actions.erase(target)
			_sync_player(target)
			_teleport(target, Heist.jail_center() + Vector3(0, 0.05, 0))
			_reward(id, Heist.COINS_PER_ARREST + lost * 10, Heist.XP_PER_ARREST)
			Net.save_progress(id, "arrests", 1)
			_broadcast_event("%s arrested %s" % [p.name, r.name], "arrest")


func _on_player_added(id: int) -> void:
	if is_authority() and Net.is_online() and id != Net.local_id:
		_rpc_vault.rpc_id(id, vault)
		_rpc_cars.rpc_id(id, cars)


func _on_player_removed(id: int) -> void:
	_actions.erase(id)
	if is_authority():
		for i in cars.size():
			if int(cars[i].driver) == id:
				_free_car(i)
	_jail.erase(id)
	if is_authority() and vault.state == Heist.Vault.CRACKING and vault.cracker == id:
		vault.state = Heist.Vault.CLOSED
		vault.cracker = 0
		_sync_vault()


# --- Cars (server) -----------------------------------------------------------

func _enter_car(id: int, car: int) -> void:
	var p: Dictionary = Net.players[id]
	var c: Dictionary = cars[car]
	c.driver = id
	p.car = car
	Net.moved_by_server(id, c.pos)
	_sync_car(car)
	_sync_player(id)


## Out of the car, standing by the driver's door (unless `place` is false
## because the server puts them somewhere else, like jail).
func _exit_car(id: int, place: bool = true) -> void:
	if not Net.players.has(id):
		return
	var p: Dictionary = Net.players[id]
	var car := int(p.get("car", -1))
	if car < 0:
		return
	p.car = -1
	_free_car(car)
	_sync_player(id)
	if place and car < cars.size():
		_teleport(id, Vehicles.exit_point(cars[car]))


func _free_car(car: int) -> void:
	if car < 0 or car >= cars.size():
		return
	var c: Dictionary = cars[car]
	c.driver = 0
	c.speed = 0.0
	c.steer = 0.0
	_sync_car(car)


# --- Telling everyone --------------------------------------------------------

func _sync_player(id: int) -> void:
	var p: Dictionary = Net.players[id]
	var fields := {"role": p.role, "bags": p.bags, "wanted": p.wanted, "jailed": p.jailed,
			"cash": p.cash, "car": int(p.get("car", -1)), "jail_left": float(_jail.get(id, 0.0))}
	_apply_player(id, fields)
	if Net.is_online():
		_rpc_player.rpc(id, fields)


func _sync_vault() -> void:
	vault_changed.emit()
	if Net.is_online():
		_rpc_vault.rpc(vault)


func _sync_car(car: int) -> void:
	car_changed.emit(car)
	if Net.is_online():
		_rpc_car.rpc(car, cars[car])


func _tell_notice(id: int, text: String) -> void:
	if id == Net.local_id:
		notice.emit(text)
	elif Net.is_online():
		_rpc_notice.rpc_id(id, text)


func _broadcast_event(text: String, kind: String) -> void:
	event.emit(text, kind)
	if Net.is_online():
		_rpc_event.rpc(text, kind)


func _teleport(id: int, pos: Vector3) -> void:
	Net.moved_by_server(id, pos)
	if id == Net.local_id:
		teleported.emit(pos)
	elif Net.is_online():
		_rpc_teleport.rpc_id(id, pos)


func _reward(id: int, coins: int, xp: int) -> void:
	if id == Net.local_id:
		_apply_reward(coins, xp)
	elif Net.is_online():
		_rpc_reward.rpc_id(id, coins, xp)


func _tell_action(id: int, kind: String, on: bool) -> void:
	if id == Net.local_id:
		_apply_action(kind, on)
	elif Net.is_online():
		_rpc_action.rpc_id(id, kind, on)


func _tell_refused(id: int, why: String) -> void:
	if id == Net.local_id:
		role_refused.emit(why)
	elif Net.is_online():
		_rpc_refused.rpc_id(id, why)


@rpc("authority", "call_remote", "reliable")
func _rpc_player(id: int, fields: Dictionary) -> void:
	_apply_player(id, fields)


@rpc("authority", "call_remote", "reliable")
func _rpc_vault(v: Dictionary) -> void:
	vault = {"state": int(v.get("state", 0)), "gold": int(v.get("gold", 0)), "cracker": int(v.get("cracker", 0))}
	vault_changed.emit()


@rpc("authority", "call_remote", "reliable")
func _rpc_car(car: int, c: Dictionary) -> void:
	if car < 0 or car >= cars.size():
		return
	cars[car] = _clean_car(c, cars[car])
	car_changed.emit(car)


@rpc("authority", "call_remote", "reliable")
func _rpc_cars(all: Array) -> void:
	if all.size() != cars.size():
		return  # a different city: keep ours
	for i in all.size():
		cars[i] = _clean_car(all[i], cars[i])
	cars_reset.emit()


@rpc("authority", "call_remote", "reliable")
func _rpc_notice(text: String) -> void:
	notice.emit(text)


func _clean_car(c: Variant, old: Dictionary) -> Dictionary:
	if not c is Dictionary:
		return old
	var d: Dictionary = c
	return {
		"kind": old.kind,
		"pos": d.get("pos", old.pos) if d.get("pos") is Vector3 else old.pos,
		"yaw": float(d.get("yaw", old.yaw)),
		"speed": float(d.get("speed", 0.0)),
		"steer": float(d.get("steer", 0.0)),
		"driver": int(d.get("driver", 0)),
	}


@rpc("authority", "call_remote", "reliable")
func _rpc_event(text: String, kind: String) -> void:
	event.emit(text, kind)


@rpc("authority", "call_remote", "reliable")
func _rpc_teleport(pos: Vector3) -> void:
	teleported.emit(pos)


@rpc("authority", "call_remote", "reliable")
func _rpc_reward(coins: int, xp: int) -> void:
	_apply_reward(coins, xp)


@rpc("authority", "call_remote", "reliable")
func _rpc_action(kind: String, on: bool) -> void:
	_apply_action(kind, on)


@rpc("authority", "call_remote", "reliable")
func _rpc_refused(why: String) -> void:
	role_refused.emit(why)


func _apply_player(id: int, fields: Dictionary) -> void:
	if not Net.players.has(id):
		return
	var p: Dictionary = Net.players[id]
	for k in ["role", "bags", "wanted", "jailed", "cash", "car"]:
		if fields.has(k):
			p[k] = fields[k]
	if id == Net.local_id:
		jail_end_ms = Time.get_ticks_msec() + int(float(fields.get("jail_left", 0.0)) * 1000) if p.jailed else 0
	player_changed.emit(id)


func _apply_reward(coins: int, xp: int) -> void:
	if Account.logged_in:
		Account.add_coins(coins)
		Account.add_xp(xp)


func _apply_action(kind: String, on: bool) -> void:
	my_action = {"kind": kind, "time": Heist.ACTION_TIME[kind], "start": Time.get_ticks_msec()} if on else {}
	action_changed.emit()
