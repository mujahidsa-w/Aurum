extends Node
## Talking and clans, run by the server like everything else.
##
## Chat: players send a line, the server cleans it, limits how often each
## player may talk, and passes it to everyone (or only to the sender's clan).
## Clans: a name and a short tag shown before members' names. Gold a member
## stashes also counts for the clan. The server keeps the clans in a file, so
## they are still there after it restarts. Members are known by player name.

signal message(from_id: int, from_name: String, text: String, kind: String)  ## kind: chat, clan, system
signal clans_changed
signal clan_refused(reason: String)

const MAX_CHAT := 120
const CHAT_GAP := 0.6               ## seconds between lines from one player
const CHAT_BURST := 4               ## lines allowed in a quick row
const CLAN_MAX_MEMBERS := 12
const CLAN_NAME_MIN := 3
const CLAN_NAME_MAX := 20
const TAG_MIN := 2
const TAG_MAX := 4

## tag -> {"name", "tag", "leader", "members": Array[String], "cash": int}
var clans: Dictionary = {}
## Where the server keeps the clans (tests use their own file).
var save_path: String = "user://clans.json"

var _chat_budget := {}              ## server: peer id -> lines it may still send now
var _chat_time := {}                ## server: peer id -> msec of its last line


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	Net.player_added.connect(_on_player_added)
	Net.player_removed.connect(func(id: int) -> void:
		_chat_budget.erase(id)
		_chat_time.erase(id))


func reset() -> void:
	clans = {}
	_chat_budget.clear()
	_chat_time.clear()


## The clan tag of player `id`, or "".
func tag_of(id: int) -> String:
	return str(Net.players.get(id, {}).get("clan", ""))


## "[TAG] Name", or just the name.
func display_name(info: Dictionary) -> String:
	var tag := str(info.get("clan", ""))
	return ("[%s] %s" % [tag, info.get("name", "")]) if tag != "" else str(info.get("name", ""))


func my_clan() -> Dictionary:
	return clans.get(tag_of(Net.local_id), {})


# --- Our requests ------------------------------------------------------------

## Say something. Lines starting with /c go only to our clan.
func send_chat(text: String) -> void:
	if Game.is_authority():
		_chat(Net.local_id, text)
	elif Net.is_online():
		_rpc_chat.rpc_id(1, text)


func create_clan(clan_name: String, tag: String) -> void:
	if Game.is_authority():
		_create(Net.local_id, clan_name, tag)
	elif Net.is_online():
		_rpc_create.rpc_id(1, clan_name, tag)


func join_clan(tag: String) -> void:
	if Game.is_authority():
		_join(Net.local_id, tag)
	elif Net.is_online():
		_rpc_join.rpc_id(1, tag)


func leave_clan() -> void:
	if Game.is_authority():
		_leave(Net.local_id)
	elif Net.is_online():
		_rpc_leave.rpc_id(1)


## Leader only: remove a member by name.
func kick(member: String) -> void:
	if Game.is_authority():
		_kick(Net.local_id, member)
	elif Net.is_online():
		_rpc_kick.rpc_id(1, member)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_chat(text: String) -> void:
	if Game.is_authority():
		_chat(multiplayer.get_remote_sender_id(), text)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_create(clan_name: String, tag: String) -> void:
	if Game.is_authority():
		_create(multiplayer.get_remote_sender_id(), clan_name, tag)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_join(tag: String) -> void:
	if Game.is_authority():
		_join(multiplayer.get_remote_sender_id(), tag)


@rpc("any_peer", "call_remote", "reliable")
func _rpc_leave() -> void:
	if Game.is_authority():
		_leave(multiplayer.get_remote_sender_id())


@rpc("any_peer", "call_remote", "reliable")
func _rpc_kick(member: String) -> void:
	if Game.is_authority():
		_kick(multiplayer.get_remote_sender_id(), member)


# --- Rules (shared, so the screen can show them too) --------------------------

static func clean_text(text: String) -> String:
	var out := ""
	for ch in text:
		var code := ch.unicode_at(0)
		out += " " if code < 32 or code == 127 else ch
	while out.contains("  "):
		out = out.replace("  ", " ")
	return out.strip_edges().left(MAX_CHAT)


static func clean_tag(tag: String) -> String:
	return tag.strip_edges().to_upper()


## "" if a clan called `clan_name` with `tag` may be made, else why not.
static func check_new_clan(clan_name: String, tag: String, existing: Dictionary) -> String:
	var n := clan_name.strip_edges()
	if n.length() < CLAN_NAME_MIN or n.length() > CLAN_NAME_MAX:
		return "Clan name must be %d–%d characters." % [CLAN_NAME_MIN, CLAN_NAME_MAX]
	if clean_text(n) != n:
		return "Clan name has characters that are not allowed."
	var t := clean_tag(tag)
	if t.length() < TAG_MIN or t.length() > TAG_MAX:
		return "Tag must be %d–%d letters or digits." % [TAG_MIN, TAG_MAX]
	for ch in t:
		if not ((ch >= "A" and ch <= "Z") or (ch >= "0" and ch <= "9")):
			return "Tag must be %d–%d letters or digits." % [TAG_MIN, TAG_MAX]
	if existing.has(t):
		return "That tag is taken."
	for other in existing.values():
		if str(other.name).to_lower() == n.to_lower():
			return "That name is taken."
	return ""


# --- Server side -------------------------------------------------------------

func _chat(id: int, raw: String) -> void:
	if not Net.players.has(id):
		return
	var text := clean_text(raw)
	var kind := "chat"
	if text.to_lower().begins_with("/c "):
		kind = "clan"
		text = text.substr(3).strip_edges()
	if text == "":
		return
	# Talking too fast: refill a few lines a second, never more than a burst.
	var now := Time.get_ticks_msec()
	var budget: float = _chat_budget.get(id, float(CHAT_BURST))
	budget = minf(float(CHAT_BURST), budget + (now - int(_chat_time.get(id, now))) / 1000.0 / CHAT_GAP)
	_chat_time[id] = now
	if budget < 1.0:
		_chat_budget[id] = budget
		_tell(id, "You are talking too fast.", "system")
		return
	_chat_budget[id] = budget - 1.0
	var tag := tag_of(id)
	if kind == "clan" and tag == "":
		_tell(id, "Join a clan to use clan chat.", "system")
		return
	var from := display_name(Net.players[id])
	for other in Net.players.keys():
		if kind == "clan" and tag_of(other) != tag:
			continue
		_deliver(other, id, from, text, kind)
	if Net.dedicated and kind == "chat":
		print("[chat] %s: %s" % [from, text])


func _create(id: int, clan_name: String, tag: String) -> void:
	var p: Dictionary = Net.players.get(id, {})
	if p.is_empty():
		return
	if tag_of(id) != "":
		_refuse(id, "Leave your clan first.")
		return
	if p.get("guest", false):
		_refuse(id, "Sign in to make a clan (guests can't).")
		return
	var why := check_new_clan(clan_name, tag, clans)
	if why != "":
		_refuse(id, why)
		return
	var t := clean_tag(tag)
	clans[t] = {"name": clan_name.strip_edges(), "tag": t, "leader": p.name, "members": [p.name], "cash": 0}
	_set_member_tag(p.name, t)
	_changed()
	_announce("%s founded the clan [%s] %s" % [p.name, t, clans[t].name])


func _join(id: int, tag: String) -> void:
	var p: Dictionary = Net.players.get(id, {})
	if p.is_empty():
		return
	var t := clean_tag(tag)
	if tag_of(id) != "":
		_refuse(id, "Leave your clan first.")
		return
	if p.get("guest", false):
		_refuse(id, "Sign in to join a clan (guests can't).")
		return
	if not clans.has(t):
		_refuse(id, "That clan is gone.")
		return
	var c: Dictionary = clans[t]
	if (c.members as Array).size() >= CLAN_MAX_MEMBERS:
		_refuse(id, "That clan is full.")
		return
	if not (c.members as Array).has(p.name):
		(c.members as Array).append(p.name)
	_set_member_tag(p.name, t)
	_changed()
	_announce("%s joined [%s] %s" % [p.name, t, c.name])


func _leave(id: int) -> void:
	var p: Dictionary = Net.players.get(id, {})
	var t := tag_of(id)
	if p.is_empty() or t == "" or not clans.has(t):
		return
	_remove_member(t, str(p.name))
	_changed()
	_announce("%s left [%s]" % [p.name, t])


func _kick(id: int, member: String) -> void:
	var p: Dictionary = Net.players.get(id, {})
	var t := tag_of(id)
	if p.is_empty() or t == "" or not clans.has(t):
		return
	if clans[t].leader != p.name:
		_refuse(id, "Only the clan leader can do that.")
		return
	if member == p.name or not (clans[t].members as Array).has(member):
		return
	_remove_member(t, member)
	_changed()
	_announce("%s was removed from [%s]" % [member, t])


func _remove_member(t: String, member: String) -> void:
	var c: Dictionary = clans[t]
	(c.members as Array).erase(member)
	_set_member_tag(member, "")
	if (c.members as Array).is_empty():
		clans.erase(t)
	elif c.leader == member:
		c.leader = c.members[0]   # the longest-standing member takes over


## Gold a member stashed: it counts for the clan too. Called by Game.
func add_clan_cash(id: int, amount: int) -> void:
	var t := tag_of(id)
	if Game.is_authority() and t != "" and clans.has(t):
		clans[t].cash = int(clans[t].cash) + amount
		_changed()


## Everyone in the city with this name gets the tag (or loses it).
func _set_member_tag(member: String, t: String) -> void:
	for id in Net.players:
		var p: Dictionary = Net.players[id]
		if p.name == member and str(p.get("clan", "")) != t:
			p.clan = t
			_sync_tag(id)


## The tag of the clan `member` belongs to, or "". (Net asks when a player
## arrives on the server.)
func clan_for_name(member: String) -> String:
	for t in clans:
		if (clans[t].members as Array).has(member):
			return t
	return ""


func _on_player_added(id: int) -> void:
	if Game.is_authority() and Net.is_online() and id != Net.local_id:
		_rpc_clans.rpc_id(id, clans)


# --- Saving (server) ---------------------------------------------------------

func load_clans() -> void:
	clans = {}
	if not FileAccess.file_exists(save_path):
		return
	var data = JSON.parse_string(FileAccess.get_file_as_string(save_path))
	if not data is Dictionary:
		return
	for t in data:
		var c = data[t]
		if c is Dictionary and c.get("members") is Array and not (c.members as Array).is_empty():
			clans[str(t)] = {"name": str(c.get("name", t)), "tag": str(t), "leader": str(c.get("leader", c.members[0])),
					"members": (c.members as Array).map(func(m): return str(m)), "cash": int(c.get("cash", 0))}


func _save() -> void:
	var f := FileAccess.open(save_path, FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(clans, "\t"))
		f.close()


# --- Telling everyone --------------------------------------------------------

func _changed() -> void:
	_save()
	clans_changed.emit()
	if Net.is_online():
		_rpc_clans.rpc(clans)


func _sync_tag(id: int) -> void:
	var t := tag_of(id)
	Game.player_changed.emit(id)
	if Net.is_online():
		_rpc_tag.rpc(id, t)


func _announce(text: String) -> void:
	for id in Net.players.keys():
		_deliver(id, 0, "", text, "system")


func _tell(id: int, text: String, kind: String) -> void:
	_deliver(id, 0, "", text, kind)


func _deliver(to: int, from_id: int, from_name: String, text: String, kind: String) -> void:
	if to == Net.local_id:
		message.emit(from_id, from_name, text, kind)
	elif Net.is_online():
		_rpc_message.rpc_id(to, from_id, from_name, text, kind)


func _refuse(id: int, why: String) -> void:
	if id == Net.local_id:
		clan_refused.emit(why)
	elif Net.is_online():
		_rpc_refused.rpc_id(id, why)


@rpc("authority", "call_remote", "reliable")
func _rpc_message(from_id: int, from_name: String, text: String, kind: String) -> void:
	message.emit(from_id, from_name, clean_text(text), kind)


@rpc("authority", "call_remote", "reliable")
func _rpc_clans(all: Dictionary) -> void:
	clans = all
	clans_changed.emit()


@rpc("authority", "call_remote", "reliable")
func _rpc_tag(id: int, t: String) -> void:
	if Net.players.has(id):
		Net.players[id].clan = t
		Game.player_changed.emit(id)


@rpc("authority", "call_remote", "reliable")
func _rpc_refused(why: String) -> void:
	clan_refused.emit(why)
