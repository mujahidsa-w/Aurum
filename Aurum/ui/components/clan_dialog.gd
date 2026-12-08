class_name ClanDialog
extends Control
## Clans in this city: your own (members, gold stashed, leave or remove
## members), making a new one, and every clan ranked by gold stashed. A second
## page ranks the players this server knows.

signal closed

var _body: VBoxContainer
var _status: Label
var _page: String = "clans"         ## or "players"
var _top: Array = []
var _tabs: Array[Button] = []


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.65)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(dim)
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(center)
	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(900, 0)
	center.add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 18)
	card.add_child(v)

	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", 12)
	for page in [["clans", "Clans"], ["players", "Top players"]]:
		var b := UiTheme.button(page[1], "", func() -> void: _show_page(page[0]))
		b.name = "Tab_" + page[0]
		b.toggle_mode = true
		_tabs.append(b)
		head.add_child(b)
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(spacer)
	var x := UiTheme.button("Close", "GhostButton", close)
	x.name = "ClanCloseButton"
	head.add_child(x)
	v.add_child(head)

	_body = VBoxContainer.new()
	_body.add_theme_constant_override("separation", 14)
	v.add_child(_body)
	_status = UiTheme.label("", "ErrorLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_status.name = "ClanStatus"
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(_status)

	Social.clans_changed.connect(_rebuild)
	Net.top_received.connect(func(list: Array) -> void:
		_top = list
		_rebuild())
	Social.clan_refused.connect(func(why: String) -> void: _status.text = why)
	Game.player_changed.connect(func(id: int) -> void:
		if id == Net.local_id: _rebuild())
	_rebuild()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		close()


func close() -> void:
	closed.emit()
	queue_free()


func _show_page(page: String) -> void:
	_page = page
	_status.text = ""
	if page == "players":
		Net.request_top()
	_rebuild()


func _rebuild() -> void:
	for c in _body.get_children():
		_body.remove_child(c)   # frees the names for the new rows now
		c.queue_free()
	for b in _tabs:
		b.set_pressed_no_signal(b.name == "Tab_" + _page)
		b.theme_type_variation = &"PrimaryButton" if b.button_pressed else &"GhostButton"
	if _page == "players":
		_build_top()
		return
	var mine := Social.my_clan()
	if mine.is_empty():
		_build_create()
	else:
		_build_mine(mine)
	_body.add_child(HSeparator.new())
	_build_list(mine)


func _build_mine(c: Dictionary) -> void:
	var me: String = Net.players.get(Net.local_id, {}).get("name", "")
	var leader: bool = c.leader == me
	var title := UiTheme.label("[%s] %s" % [c.tag, c.name], "TitleLabel")
	title.name = "MyClanTitle"
	_body.add_child(title)
	_body.add_child(UiTheme.label("Gold stashed together: $%s · Leader: %s" % [CurrencyChip.format_number(int(c.cash)), c.leader], "GoldLabel"))
	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 18)
	grid.add_theme_constant_override("v_separation", 8)
	for m in c.members:
		var online := _online(str(m))
		var l := UiTheme.label(str(m) + ("  ★" if m == c.leader else ""), "" if online else "MutedLabel")
		l.custom_minimum_size.x = 250
		var row := HBoxContainer.new()
		row.add_child(l)
		if leader and m != me:
			var kick := UiTheme.button("Remove", "GhostButton", func() -> void: Social.kick(str(m)))
			kick.name = "Kick_" + str(m)
			row.add_child(kick)
		grid.add_child(row)
	_body.add_child(grid)
	var note := UiTheme.label("Start a chat line with /c to talk only to your clan.", "MutedLabel")
	note.add_theme_font_size_override("font_size", 20)
	_body.add_child(note)
	var leave := UiTheme.button("Leave clan", "", Social.leave_clan)
	leave.name = "LeaveClanButton"
	leave.add_theme_color_override("font_color", UiTheme.DANGER)
	_body.add_child(leave)


func _build_create() -> void:
	_body.add_child(UiTheme.label("You are not in a clan. Make one, or join one below.", "MutedLabel"))
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 14)
	var clan_name := LineEdit.new()
	clan_name.name = "ClanNameField"
	clan_name.placeholder_text = "Clan name"
	clan_name.max_length = Social.CLAN_NAME_MAX
	clan_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(clan_name)
	var tag := LineEdit.new()
	tag.name = "ClanTagField"
	tag.placeholder_text = "TAG"
	tag.max_length = Social.TAG_MAX
	tag.custom_minimum_size.x = 150
	tag.text_changed.connect(func(t: String) -> void:
		var up := t.to_upper()
		if up != t:
			tag.text = up
			tag.caret_column = up.length())
	row.add_child(tag)
	var make := UiTheme.button("Create", "PrimaryButton", func() -> void:
		var why := Social.check_new_clan(clan_name.text, tag.text, Social.clans)
		_status.text = why
		if why == "":
			Social.create_clan(clan_name.text, tag.text))
	make.name = "CreateClanButton"
	row.add_child(make)
	_body.add_child(row)


func _build_list(mine: Dictionary) -> void:
	var list := Social.clans.values()
	list.sort_custom(func(a, b) -> bool: return int(a.cash) > int(b.cash))
	if list.is_empty():
		_body.add_child(UiTheme.label("No clans in this city yet.", "MutedLabel"))
		return
	_body.add_child(UiTheme.label("Top clans", "MutedLabel"))
	var rank := 0
	for c in list.slice(0, 8):
		rank += 1
		var row := HBoxContainer.new()
		row.name = "ClanRow_" + str(c.tag)
		row.add_theme_constant_override("separation", 16)
		var l := UiTheme.label("%d.  [%s] %s" % [rank, c.tag, c.name])
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(l)
		row.add_child(UiTheme.label("%d/%d" % [c.members.size(), Social.CLAN_MAX_MEMBERS], "MutedLabel"))
		var cash := UiTheme.label("$" + CurrencyChip.format_number(int(c.cash)), "GoldLabel")
		cash.custom_minimum_size.x = 160
		cash.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		row.add_child(cash)
		if mine.is_empty():
			var join := UiTheme.button("Join", "", func() -> void: Social.join_clan(str(c.tag)))
			join.name = "Join_" + str(c.tag)
			join.disabled = c.members.size() >= Social.CLAN_MAX_MEMBERS
			row.add_child(join)
		_body.add_child(row)


func _build_top() -> void:
	_body.add_child(UiTheme.label("Best players on this server, by gold stashed", "MutedLabel"))
	if _top.is_empty():
		_body.add_child(UiTheme.label("Nobody has stashed gold or made an arrest yet.", "MutedLabel"))
		return
	var grid := GridContainer.new()
	grid.name = "TopPlayers"
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 34)
	grid.add_theme_constant_override("v_separation", 8)
	for h in ["Player", "Gold stashed", "Robberies", "Arrests"]:
		grid.add_child(UiTheme.label(h, "MutedLabel"))
	var rank := 0
	for r in _top:
		rank += 1
		var who := UiTheme.label("%d.  %s" % [rank, r.name], "GoldLabel" if r.name == Net.players.get(Net.local_id, {}).get("name", "") else "")
		who.custom_minimum_size.x = 330
		grid.add_child(who)
		grid.add_child(UiTheme.label("$" + CurrencyChip.format_number(int(r.stashed)), "GoldLabel"))
		grid.add_child(UiTheme.label(str(int(r.heists))))
		grid.add_child(UiTheme.label(str(int(r.arrests))))
	_body.add_child(grid)


func _online(member: String) -> bool:
	for id in Net.players:
		if Net.players[id].name == member:
			return true
	return false
