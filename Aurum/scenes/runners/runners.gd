extends Control
## Runner roster: browse every runner, see stats in 3D, buy and equip.

const LOBBY := "res://scenes/lobby/lobby.tscn"

var _focused: String = ""
var _confirming: String = ""
var _cards := {}

var _stage: CharacterStage
var _coins: CurrencyChip
var _gems: CurrencyChip
var _name: Label
var _rarity: Label
var _desc: Label
var _stat_bars := {}
var _action: Button
var _hint: Label


func _ready() -> void:
	add_child(AurumBackground.new())

	var m := MarginContainer.new()
	m.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(m)
	UiTheme.apply_safe_area(m, 36)

	var root := VBoxContainer.new()
	root.add_theme_constant_override("separation", 22)
	m.add_child(root)

	# Top bar
	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 18)
	var back := UiTheme.button("Back", "", _back)
	back.name = "BackButton"
	back.custom_minimum_size = Vector2(150, 0)
	top.add_child(back)
	top.add_child(UiTheme.label("RUNNERS", "TitleLabel"))
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(spacer)
	_coins = CurrencyChip.new(CurrencyIcon.Kind.COIN)
	top.add_child(_coins)
	_gems = CurrencyChip.new(CurrencyIcon.Kind.GEM)
	top.add_child(_gems)
	root.add_child(top)

	# Body: roster | 3D stage | details
	var body := HBoxContainer.new()
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 24)
	root.add_child(body)

	var scroll := ScrollContainer.new()
	scroll.custom_minimum_size = Vector2(560, 0)
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	body.add_child(scroll)
	var grid := GridContainer.new()
	grid.columns = 2
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	grid.add_theme_constant_override("h_separation", 16)
	grid.add_theme_constant_override("v_separation", 16)
	scroll.add_child(grid)
	var group := ButtonGroup.new()
	for r in Runners.LIST:
		grid.add_child(_make_card(r, group))

	_stage = CharacterStage.new()
	_stage.name = "CharacterStage"
	_stage.runner_id = Account.selected_runner
	_stage.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body.add_child(_stage)

	body.add_child(_build_details())

	Account.profile_changed.connect(_refresh)
	_focus(Account.selected_runner)


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		_back()


# --- Building ----------------------------------------------------------------

func _make_card(r: Dictionary, group: ButtonGroup) -> Button:
	var b := Button.new()
	b.name = "Card_" + str(r.id)
	b.theme_type_variation = &"CardButton"
	b.toggle_mode = true
	b.button_group = group
	b.custom_minimum_size = Vector2(260, 168)
	b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	b.pressed.connect(_focus.bind(str(r.id)))

	var v := VBoxContainer.new()
	v.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	v.offset_left = 22
	v.offset_right = -22
	v.offset_top = 16
	v.offset_bottom = -16
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_theme_constant_override("separation", 4)
	b.add_child(v)

	var strip := ColorRect.new()
	strip.color = Runners.RARITY_COLORS[r.rarity]
	strip.custom_minimum_size = Vector2(48, 6)
	strip.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_child(strip)
	var title := UiTheme.label(str(r.name), "HeaderLabel")
	title.add_theme_font_size_override("font_size", 32)
	v.add_child(title)
	var rarity := UiTheme.label(Runners.RARITY_NAMES[r.rarity], "SmallLabel")
	rarity.add_theme_color_override("font_color", Runners.RARITY_COLORS[r.rarity])
	v.add_child(rarity)
	var fill := Control.new()
	fill.size_flags_vertical = Control.SIZE_EXPAND_FILL
	fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_child(fill)

	var status := HBoxContainer.new()
	status.name = "Status"
	status.add_theme_constant_override("separation", 8)
	status.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var icon := CurrencyIcon.new(CurrencyIcon.Kind.GEM if r.currency == "gems" else CurrencyIcon.Kind.COIN, 26)
	icon.name = "Icon"
	status.add_child(icon)
	var st := UiTheme.label("", "SmallLabel")
	st.name = "Text"
	status.add_child(st)
	v.add_child(status)

	_cards[r.id] = b
	return b


func _build_details() -> PanelContainer:
	var panel := PanelContainer.new()
	panel.theme_type_variation = &"GlassPanel"
	panel.custom_minimum_size = Vector2(470, 0)
	panel.size_flags_horizontal = Control.SIZE_SHRINK_END
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 16)
	panel.add_child(v)

	_rarity = UiTheme.label("", "SmallLabel")
	v.add_child(_rarity)
	_name = UiTheme.label("", "TitleLabel")
	v.add_child(_name)
	_desc = UiTheme.label("", "MutedLabel")
	_desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_desc.custom_minimum_size = Vector2(0, 100)
	v.add_child(_desc)

	for stat in Runners.STATS:
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 6)
		var l := UiTheme.label(stat[1], "SmallLabel")
		l.custom_minimum_size = Vector2(130, 0)
		row.add_child(l)
		var pips: Array[Panel] = []
		for i in Runners.MAX_STAT:
			var pip := Panel.new()
			pip.custom_minimum_size = Vector2(52, 16)
			pip.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			row.add_child(pip)
			pips.append(pip)
		_stat_bars[stat[0]] = pips
		v.add_child(row)

	var fill := Control.new()
	fill.size_flags_vertical = Control.SIZE_EXPAND_FILL
	v.add_child(fill)

	_hint = UiTheme.label("", "MutedLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(_hint)
	_action = UiTheme.button("", "PrimaryButton", _on_action)
	_action.name = "ActionButton"
	_action.custom_minimum_size = Vector2(0, 96)
	_action.clip_text = true
	_action.add_theme_font_size_override("font_size", 32)
	v.add_child(_action)
	return panel


# --- State -------------------------------------------------------------------

func _focus(id: String) -> void:
	if _focused != id:
		_confirming = ""
	_focused = id
	_stage.show_runner(id)
	Settings.vibrate(15)
	_refresh()


func _refresh() -> void:
	_coins.set_amount(Account.coins)
	_gems.set_amount(Account.gems)

	for rr in Runners.LIST:
		var b: Button = _cards[rr.id]
		b.set_pressed_no_signal(rr.id == _focused)
		var icon := b.find_child("Icon", true, false) as Control
		var text := b.find_child("Text", true, false) as Label
		icon.visible = false
		text.remove_theme_color_override("font_color")
		if rr.id == Account.selected_runner:
			text.text = "EQUIPPED"
			text.add_theme_color_override("font_color", UiTheme.SUCCESS)
		elif Account.owns_runner(rr.id):
			text.text = "Owned"
		elif Account.level < int(rr.level):
			text.text = "Level %d" % rr.level
			text.add_theme_color_override("font_color", UiTheme.MUTED)
		else:
			icon.visible = true
			text.text = CurrencyChip.format_number(int(rr.price))

	var r := Runners.get_runner(_focused)
	var color: Color = Runners.RARITY_COLORS[r.rarity]
	_rarity.text = Runners.RARITY_NAMES[r.rarity].to_upper()
	_rarity.add_theme_color_override("font_color", color)
	_name.text = r.name
	_desc.text = r.desc
	for stat in Runners.STATS:
		var value := int(r[stat[0]])
		var pips: Array[Panel] = _stat_bars[stat[0]]
		for i in pips.size():
			var on := i < value
			pips[i].add_theme_stylebox_override("panel",
					UiTheme.box(color if on else UiTheme.BG_2, 6, 1, color.darkened(0.3) if on else UiTheme.LINE, 0, 0))

	_hint.text = ""
	_action.disabled = false
	if r.id == Account.selected_runner:
		_action.text = "EQUIPPED"
		_action.disabled = true
	elif Account.owns_runner(r.id):
		_action.text = "EQUIP"
	elif Account.level < int(r.level):
		_action.text = "LOCKED"
		_action.disabled = true
		_hint.text = "Reach level %d to unlock." % r.level
	else:
		var price := CurrencyChip.format_number(int(r.price))
		var cur := "gems" if r.currency == "gems" else "coins"
		if _confirming == r.id:
			_action.text = "CONFIRM  ·  %s %s" % [price, cur]
			_hint.text = "Tap again to buy."
		else:
			_action.text = "BUY  ·  %s %s" % [price, cur]
		if Account.balance(r.currency) < int(r.price):
			_hint.text = "You need %s more %s." % [
				CurrencyChip.format_number(int(r.price) - Account.balance(r.currency)), cur]


func _on_action() -> void:
	var id := _focused
	if Account.owns_runner(id):
		Account.equip_runner(id)
		Settings.vibrate(30)
		UiTheme.toast("%s equipped" % Runners.get_runner(id).name)
		return
	var r := Runners.get_runner(id)
	if Account.balance(r.currency) < int(r.price):
		UiTheme.toast("Not enough %s" % r.currency)
		Settings.vibrate(60)
		return
	if _confirming != id:
		_confirming = id
		_refresh()
		return
	_confirming = ""
	var err := Account.buy_runner(id)
	if err != "":
		UiTheme.toast(err)
		return
	Settings.vibrate(60)
	UiTheme.toast("%s unlocked and equipped!" % r.name)


func _back() -> void:
	SceneLoader.swap_to(LOBBY)
