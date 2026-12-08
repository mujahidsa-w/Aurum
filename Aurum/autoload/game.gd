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
signal shot(shooter: int, from: Vector3, to: Vector3, hit: bool)  ## someone fired (for effects)
signal hit_confirmed(target: int)              ## our shot hit someone
signal hurt(amount: int)                       ## we lost health

## Shared vault state: {"state": Heist.Vault, "gold": int, "cracker": peer id}
var vault := {"state": Heist.Vault.CLOSED, "gold": Heist.GOLD_MAX, "cracker": 0}
## Our own action while the server lets us hold it: {"kind", "time", "start"}
var my_action := {}
## When our jail time ends (local msec), for the countdown.
var jail_end_ms: int = 0
## When we get up again after going down (local msec).
var down_end_ms: int = 0
## Every car: {"kind", "pos", "yaw", "speed", "steer", "driver": peer id or 0}.
var cars: Array = Vehicles.initial_state()

var _actions := {}        ## server: peer id -> {"kind", "target", "elapsed"}
var _jail := {}           ## server: peer id -> seconds left
var _restock: float = 0.0
var _guns := {}           ## server: peer id -> gun kind -> {"ammo", "next", "reload_until"} (msec)
var _last_hit := {}       ## server: peer id -> msec when last hurt
var _down := {}           ## server: peer id -> seconds until they get up
var _regen_tick: float = 0.0

## Our own gun in hand, as we see it (the server keeps the real count).
var ammo: int = Weapons.MAG
var reload_until_ms: int = 0
var _next_shot_ms: int = 0
var _ammo_left := {}      ## our rounds left in each gun we are not holding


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
	_guns.clear()
	_last_hit.clear()
	_down.clear()
	ammo = Weapons.MAG
	_ammo_left.clear()
	reload_until_ms = 0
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


## Fire our gun from `origin` along `dir`; `target` is who we think we hit
## (0 for nobody). We show the shot at once; the server decides the hit.
## Returns false when the gun is not ready (still firing or reloading).
func shoot(origin: Vector3, dir: Vector3, target: int) -> bool:
	var now := Time.get_ticks_msec()
	if now < _next_shot_ms or now < reload_until_ms or not Weapons.can_shoot(Net.players.get(Net.local_id, {})):
		return false
	_next_shot_ms = now + int(float(current_gun_stats().gap) * 1000)
	ammo -= 1
	if is_authority():
		_shoot(Net.local_id, origin, dir, target)
	elif Net.is_online():
		_rpc_shoot.rpc_id(1, origin, dir, target)
	if ammo <= 0:
		reload()
	return true


func reload() -> void:
	var now := Time.get_ticks_msec()
	var g := current_gun_stats()
	if now < reload_until_ms or ammo == int(g.mag):
		return
	reload_until_ms = now + int(float(g.reload) * 1000)
	ammo = int(g.mag)
	if is_authority():
		_reload(Net.local_id)
	elif Net.is_online():
		_rpc_reload.rpc_id(1)


func reloading() -> bool:
	return Time.get_ticks_msec() < reload_until_ms


## The gun we hold (or would draw): "pistol", "ak"...
func current_gun() -> String:
	return str(Net.players.get(Net.local_id, {}).get("gun", "pistol"))


func current_gun_stats() -> Dictionary:
	return Weapons.gun(current_gun())


## Switch to another of our guns (each keeps its own rounds).
func choose_gun(kind: String) -> void:
	var me: Dictionary = Net.players.get(Net.local_id, {})
	if me.is_empty() or not Weapons.owned(me).has(kind) or kind == current_gun():
		return
	_ammo_left[current_gun()] = ammo
	me.gun = kind
	ammo = int(_ammo_left.get(kind, Weapons.gun(kind).mag))
	reload_until_ms = 0
	if is_authority():
		_choose_gun(Net.local_id, kind)
	elif Net.is_online():
		_rpc_gun.rpc_id(1, kind)
	player_changed.emit(Net.local_id)


## Buy at the gun store; the server answers with a notice.
func buy(item: String) -> void:
	if is_authority():
		_buy(Net.local_id, item)
	elif Net.is_online():
		_rpc_buy.rpc_id(1, item)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_gun(kind: String) -> void:
	if is_authority():
		_choose_gun(multiplayer.get_remote_sender_id(), kind)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_buy(item: String) -> void:
	if is_authority():
		_buy(multiplayer.get_remote_sender_id(), item)


@rpc("any_peer", "call_remote", "unreliable_ordered")
func _rpc_shoot(origin: Vector3, dir: Vector3, target: int) -> void:
	if is_authority():
		_shoot(multiplayer.get_remote_sender_id(), origin, dir, target)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_reload() -> void:
	if is_authority():
		_reload(multiplayer.get_remote_sender_id())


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
	p.hp = Weapons.MAX_HEALTH
	p.down = false
	_down.erase(id)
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
			Net.players[id].hp = Weapons.MAX_HEALTH
			_sync_player(id)
			_teleport(id, Heist.spawn_for("robber", id))
		elif not Heist.in_jail(Net.players[id].pos):
			_teleport(id, Heist.jail_center() + Vector3(0, 0.05, 0))  # no escaping

	_process_health(delta)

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
			r.down = false
			r.hp = Weapons.MAX_HEALTH
			_down.erase(target)
			_jail[target] = Heist.JAIL_TIME
			_actions.erase(target)
			_sync_player(target)
			_teleport(target, Heist.jail_center() + Vector3(0, 0.05, 0))
			_reward(id, Heist.COINS_PER_ARREST + lost * 10, Heist.XP_PER_ARREST)
			p.cash += Heist.ARREST_CASH + lost * Heist.ARREST_CASH_PER_BAG
			_sync_player(id)
			Net.save_progress(id, "arrests", 1)
			_broadcast_event("%s arrested %s" % [p.name, r.name], "arrest")


func _on_player_added(id: int) -> void:
	if is_authority() and Net.is_online() and id != Net.local_id:
		_rpc_vault.rpc_id(id, vault)
		_rpc_cars.rpc_id(id, cars)


func _on_player_removed(id: int) -> void:
	_actions.erase(id)
	_guns.erase(id)
	_last_hit.erase(id)
	_down.erase(id)
	if is_authority():
		for i in cars.size():
			if int(cars[i].driver) == id:
				_free_car(i)
	_jail.erase(id)
	if is_authority() and vault.state == Heist.Vault.CRACKING and vault.cracker == id:
		vault.state = Heist.Vault.CLOSED
		vault.cracker = 0
		_sync_vault()


# --- Guns and health (server) -------------------------------------------------

func _gun(id: int) -> Dictionary:
	var kind: String = Net.players.get(id, {}).get("gun", "pistol")
	if not _guns.has(id):
		_guns[id] = {}
	if not _guns[id].has(kind):
		_guns[id][kind] = {"ammo": int(Weapons.gun(kind).mag), "next": 0, "reload_until": 0}
	return _guns[id][kind]


func _choose_gun(id: int, kind: String) -> void:
	var p: Dictionary = Net.players.get(id, {})
	if p.is_empty() or not Weapons.owned(p).has(kind):
		return
	p.gun = kind
	_sync_player(id)


func _buy(id: int, item: String) -> void:
	var p: Dictionary = Net.players.get(id, {})
	var why := Shop.can_buy(p, item)
	if why != "":
		_tell_notice(id, why)
		return
	p.cash = int(p.cash) - Shop.price(item)
	if item == "armor":
		p.armor = Weapons.MAX_ARMOR
	else:
		p.guns = Weapons.owned(p) + [item]
	_sync_player(id)
	Net.save_progress(id)
	_tell_notice(id, "Bought: %s." % Shop.item_name(item) + ("" if item == "armor" else " Press Q to switch guns."))


func _shoot(id: int, origin: Vector3, dir: Vector3, target: int) -> void:
	var p: Dictionary = Net.players.get(id, {})
	if p.is_empty() or not Weapons.can_shoot(p) or not origin.is_finite() or not dir.is_finite() or dir.length() < 0.5:
		return
	dir = dir.normalized()
	var gun := _gun(id)
	var stats := Weapons.gun(str(p.get("gun", "pistol")))
	var now := Time.get_ticks_msec()
	# Some slack: shots that left on time can arrive close together.
	if now < int(gun.next) or now < int(gun.reload_until) or int(gun.ammo) <= 0:
		return
	if origin.distance_to((p.pos as Vector3) + Vector3(0, Weapons.CHEST, 0)) > Weapons.MUZZLE_SLACK:
		return
	gun.ammo = int(gun.ammo) - 1
	gun.next = now + int(float(stats.gap) * 1000 * 0.7)

	var end := origin + dir * float(stats.range)
	var wall := _world_hit(origin, end)
	if wall != Vector3.INF:
		end = wall
	var hit := 0
	if target != 0 and Net.players.has(target):
		var q: Dictionary = Net.players[target]
		var r := Weapons.ray_to_body(origin, dir, q.pos)
		if Weapons.can_hit(p, q) == "" and Weapons.hits(origin, dir, q.pos, Weapons.LAG_SLACK, float(stats.range)) \
				and r.y <= origin.distance_to(end) + 0.4:
			hit = target
			end = origin + dir * r.y
	_tell_shot(id, origin, end, hit != 0)
	if hit != 0:
		_damage(hit, int(stats.damage), id)
		if id == Net.local_id:
			hit_confirmed.emit(hit)
		elif Net.is_online():
			_rpc_hit_confirmed.rpc_id(id, hit)


func _reload(id: int) -> void:
	var gun := _gun(id)
	var now := Time.get_ticks_msec()
	if now < int(gun.reload_until):
		return
	# Allow for the trip: the player's own timer started a little earlier.
	var stats := Weapons.gun(str(Net.players.get(id, {}).get("gun", "pistol")))
	gun.reload_until = now + int(float(stats.reload) * 1000 * 0.8)
	gun.ammo = int(stats.mag)


## First wall or building between two points (the server's copy of the city).
func _world_hit(from: Vector3, to: Vector3) -> Vector3:
	var world := get_tree().root.get_world_3d()
	if world == null:
		return Vector3.INF
	var q := PhysicsRayQueryParameters3D.create(from, to, 1)
	var hit := world.direct_space_state.intersect_ray(q)
	return hit.position if not hit.is_empty() else Vector3.INF


func _damage(id: int, amount: int, by: int) -> void:
	var q: Dictionary = Net.players[id]
	# Armour takes it first.
	var soak := mini(int(q.get("armor", 0)), amount)
	q.armor = int(q.get("armor", 0)) - soak
	amount -= soak
	q.hp = maxi(0, int(q.get("hp", Weapons.MAX_HEALTH)) - amount)
	_last_hit[id] = Time.get_ticks_msec()
	if q.hp == 0:
		q.down = true
		_down[id] = Weapons.COP_DOWN_TIME if q.role == "cop" else Weapons.ROBBER_DOWN_TIME
		_stop(id, false)
		var who: String = Net.players[by].name if Net.players.has(by) else "Someone"
		_broadcast_event("%s took down %s" % [who, q.name], "arrest" if q.role == "robber" else "alarm")
	_sync_player(id)


func _process_health(delta: float) -> void:
	for id in _down.keys():
		if not Net.players.has(id):
			_down.erase(id)
			continue
		_down[id] -= delta
		if _down[id] > 0.0:
			continue
		_down.erase(id)
		var p: Dictionary = Net.players[id]
		p.down = false
		if p.role == "cop":
			p.hp = Weapons.MAX_HEALTH
			_sync_player(id)
			_teleport(id, Heist.spawn_for("cop", id))
		else:
			p.hp = Weapons.GET_UP_HEALTH
			_sync_player(id)
	# Heal people who have not been hurt for a while, once a second.
	_regen_tick += delta
	if _regen_tick < 1.0:
		return
	var now := Time.get_ticks_msec()
	for id in Net.players:
		var p: Dictionary = Net.players[id]
		var hp := int(p.get("hp", Weapons.MAX_HEALTH))
		if hp >= Weapons.MAX_HEALTH or p.get("down", false):
			continue
		var since := (now - int(_last_hit.get(id, 0))) / 1000.0
		var healed := int(Weapons.regen(hp, since, _regen_tick))
		if healed != hp:
			p.hp = healed
			_sync_player(id)
	_regen_tick = 0.0


func _tell_shot(id: int, from: Vector3, to: Vector3, hit: bool) -> void:
	if id != Net.local_id:
		shot.emit(id, from, to, hit)
	if Net.is_online():
		for other in Net.players:
			if other != id and other != Net.local_id:
				_rpc_shot.rpc_id(other, id, from, to, hit)


@rpc("authority", "call_remote", "unreliable")
func _rpc_shot(id: int, from: Vector3, to: Vector3, hit: bool) -> void:
	shot.emit(id, from, to, hit)


@rpc("authority", "call_remote", "reliable")
func _rpc_hit_confirmed(target: int) -> void:
	hit_confirmed.emit(target)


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
			"cash": p.cash, "car": int(p.get("car", -1)), "jail_left": float(_jail.get(id, 0.0)),
			"hp": int(p.get("hp", Weapons.MAX_HEALTH)), "down": bool(p.get("down", false)),
			"down_left": float(_down.get(id, 0.0)),
			"gun": str(p.get("gun", "pistol")), "guns": Weapons.owned(p), "armor": int(p.get("armor", 0))}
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
	var old_hp := int(p.get("hp", Weapons.MAX_HEALTH))
	for k in ["role", "bags", "wanted", "jailed", "cash", "car", "hp", "down", "armor"]:
		if fields.has(k):
			p[k] = fields[k]
	if fields.get("guns") is Array:
		p.guns = Weapons.owned({"guns": fields.guns})
	if Weapons.GUNS.has(str(fields.get("gun", ""))) and p.guns.has(str(fields.gun)):
		p.gun = str(fields.gun)
	if id == Net.local_id:
		if int(p.hp) < old_hp:
			hurt.emit(old_hp - int(p.hp))
		down_end_ms = Time.get_ticks_msec() + int(float(fields.get("down_left", 0.0)) * 1000) if p.down else 0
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
