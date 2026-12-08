extends Control
## Main lobby: profile and currencies, mode selection, 3D character preview,
## daily reward, navigation and the PLAY button.

const LOGIN := "res://scenes/login/login.tscn"

## "soon": shown but not playable yet.
const MODES := [
	{"id": "city", "name": "Cops & Robbers", "desc": "Rob the bank or catch robbers.", "unlock": 1},
	{"id": "heist", "name": "Clan Wars", "desc": "Crews fight for the city.", "unlock": 1, "soon": true},
	{"id": "ranked", "name": "Ranked", "desc": "Climb the leaderboard.", "unlock": 5},
]

var _name_label: Label
var _level_label: Label
var _xp_bar: ProgressBar
var _coins: CurrencyChip
var _gems: CurrencyChip
var _stage: CharacterStage
var _avatar_letter: Label
var _daily_button: Button
var _play: Button
var _mode_buttons := {}


func _ready() -> void:
	add_child(AurumBackground.new())

	var m := MarginContainer.new()
	m.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(m)
	UiTheme.apply_safe_area(m, 36)

	var root := VBoxContainer.new()
	root.add_theme_constant_override("separation", 24)
	m.add_child(root)

	root.add_child(_build_top_bar())

	var middle := HBoxContainer.new()
	middle.size_flags_vertical = Control.SIZE_EXPAND_FILL
	middle.add_theme_constant_override("separation", 28)
	root.add_child(middle)
	middle.add_child(_build_modes())
	middle.add_child(_build_stage())
	middle.add_child(_build_side_cards())

	root.add_child(_build_bottom_bar())

	Account.profile_changed.connect(_refresh)
	_refresh()
	_play.grab_focus.call_deferred()


# --- Sections ----------------------------------------------------------------

func _build_top_bar() -> HBoxContainer:
	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 18)

	var profile := PanelContainer.new()
	profile.theme_type_variation = &"GlassPanel"
	var ph := HBoxContainer.new()
	ph.add_theme_constant_override("separation", 18)
	profile.add_child(ph)

	var avatar := PanelContainer.new()
	avatar.custom_minimum_size = Vector2(76, 76)
	avatar.add_theme_stylebox_override("panel", UiTheme.box(UiTheme.GOLD, 38, 3, UiTheme.GOLD_LIGHT, 0, 0))
	_avatar_letter = UiTheme.label("", "HeaderLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_avatar_letter.add_theme_color_override("font_color", UiTheme.BG)
	avatar.add_child(_avatar_letter)
	ph.add_child(avatar)

	var info := VBoxContainer.new()
	info.add_theme_constant_override("separation", 4)
	info.alignment = BoxContainer.ALIGNMENT_CENTER
	_name_label = UiTheme.label("", "GoldLabel")
	info.add_child(_name_label)
	var lv := HBoxContainer.new()
	lv.add_theme_constant_override("separation", 12)
	_level_label = UiTheme.label("", "SmallLabel")
	lv.add_child(_level_label)
	_xp_bar = ProgressBar.new()
	_xp_bar.show_percentage = false
	_xp_bar.custom_minimum_size = Vector2(200, 12)
	_xp_bar.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	lv.add_child(_xp_bar)
	info.add_child(lv)
	ph.add_child(info)
	bar.add_child(profile)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(spacer)

	_coins = CurrencyChip.new(CurrencyIcon.Kind.COIN)
	bar.add_child(_coins)
	_gems = CurrencyChip.new(CurrencyIcon.Kind.GEM)
	bar.add_child(_gems)

	var settings := UiTheme.button("Settings", "", _open_settings)
	settings.name = "SettingsButton"
	settings.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	bar.add_child(settings)
	return bar


func _build_modes() -> VBoxContainer:
	var v := VBoxContainer.new()
	v.custom_minimum_size = Vector2(440, 0)
	v.add_theme_constant_override("separation", 16)
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_child(UiTheme.label("GAME MODE", "MutedLabel"))

	var group := ButtonGroup.new()
	for mode in MODES:
		var b := Button.new()
		b.name = "Mode_" + str(mode.id)
		b.theme_type_variation = &"CardButton"
		b.toggle_mode = true
		b.button_group = group
		b.custom_minimum_size = Vector2(0, 118)
		var inner := MarginContainer.new()
		inner.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		inner.mouse_filter = Control.MOUSE_FILTER_IGNORE
		for side in ["left", "right"]:
			inner.add_theme_constant_override("margin_" + side, 28)
		var texts := VBoxContainer.new()
		texts.alignment = BoxContainer.ALIGNMENT_CENTER
		texts.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var title := UiTheme.label(str(mode.name), "HeaderLabel")
		title.name = "Title"
		title.add_theme_font_size_override("font_size", 32)
		texts.add_child(title)
		var desc := UiTheme.label("", "MutedLabel")
		desc.name = "Desc"
		texts.add_child(desc)
		inner.add_child(texts)
		b.add_child(inner)
		b.pressed.connect(_on_mode_pressed.bind(mode))
		v.add_child(b)
		_mode_buttons[mode.id] = b
	return v


func _build_side_cards() -> VBoxContainer:
	var v := VBoxContainer.new()
	v.custom_minimum_size = Vector2(400, 0)
	v.add_theme_constant_override("separation", 20)
	v.alignment = BoxContainer.ALIGNMENT_CENTER

	var daily := PanelContainer.new()
	daily.theme_type_variation = &"GlassPanel"
	var dv := VBoxContainer.new()
	dv.add_theme_constant_override("separation", 12)
	daily.add_child(dv)
	dv.add_child(UiTheme.label("DAILY REWARD", "MutedLabel"))
	var amount := HBoxContainer.new()
	amount.add_theme_constant_override("separation", 12)
	amount.add_child(CurrencyIcon.new(CurrencyIcon.Kind.COIN, 44))
	amount.add_child(UiTheme.label("%d coins" % Account.DAILY_REWARD, "HeaderLabel"))
	dv.add_child(amount)
	_daily_button = UiTheme.button("", "", _on_claim_daily)
	_daily_button.name = "DailyButton"
	dv.add_child(_daily_button)
	v.add_child(daily)

	var news := PanelContainer.new()
	news.theme_type_variation = &"GlassPanel"
	var nv := VBoxContainer.new()
	nv.add_theme_constant_override("separation", 8)
	news.add_child(nv)
	nv.add_child(UiTheme.label("NEWS", "MutedLabel"))
	nv.add_child(UiTheme.label("The bank is open", "GoldLabel"))
	var body := UiTheme.label("Cops and robbers are here: rob the Aurum Bank or put robbers in jail.", "SmallLabel")
	body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	nv.add_child(body)
	v.add_child(news)
	return v


func _build_bottom_bar() -> HBoxContainer:
	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 16)
	for item in ["Shop", "Character", "Missions", "Friends"]:
		var action := SceneLoader.go_to_creator if item == "Character" else _coming_soon.bind(item)
		if item == "Shop":
			action = _open_shop
		var b := UiTheme.button(item, "", action)
		b.name = item + "Button"
		b.custom_minimum_size = Vector2(170, 84)
		bar.add_child(b)
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bar.add_child(spacer)
	_play = UiTheme.button("PLAY", "PrimaryButton", _on_play)
	_play.name = "PlayButton"
	_play.custom_minimum_size = Vector2(380, 110)
	_play.add_theme_font_size_override("font_size", 52)
	bar.add_child(_play)
	return bar


## The player's character in 3D, with an edit button underneath.
func _build_stage() -> VBoxContainer:
	var v := VBoxContainer.new()
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	v.size_flags_stretch_ratio = 1.6
	_stage = CharacterStage.new()
	_stage.name = "CharacterStage"
	_stage.look = Account.character
	_stage.size_flags_vertical = Control.SIZE_EXPAND_FILL
	v.add_child(_stage)
	var edit := UiTheme.button("Edit character", "GhostButton", SceneLoader.go_to_creator)
	edit.name = "EditCharacterButton"
	edit.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	v.add_child(edit)
	return v


# --- State -------------------------------------------------------------------

func _refresh() -> void:
	_name_label.text = Account.display_name
	_avatar_letter.text = Account.display_name.left(1).to_upper()
	_level_label.text = "Lv. %d" % Account.level
	_xp_bar.max_value = Account.xp_to_next_level()
	_xp_bar.value = Account.xp
	_coins.set_amount(Account.coins)
	_gems.set_amount(Account.gems)
	_stage.show_look(Account.character)

	var can_claim := Account.can_claim_daily()
	_daily_button.disabled = not can_claim
	_daily_button.text = "Claim" if can_claim else "Come back tomorrow"

	for mode in MODES:
		var b: Button = _mode_buttons[mode.id]
		var soon: bool = mode.get("soon", false)
		var locked: bool = soon or Account.level < int(mode.unlock)
		b.disabled = locked
		var title := b.find_child("Title", true, false) as Label
		var desc := b.find_child("Desc", true, false) as Label
		title.modulate = Color(1, 1, 1, 0.45) if locked else Color.WHITE
		if soon:
			desc.text = "%s · Coming soon" % mode.desc
		elif locked:
			desc.text = "Locked · reach level %d" % mode.unlock
		else:
			desc.text = str(mode.desc)
		b.set_pressed_no_signal(mode.id == Account.selected_mode and not locked)
	var current := _current_mode()
	_play.tooltip_text = current.name


func _current_mode() -> Dictionary:
	for mode in MODES:
		if mode.id == Account.selected_mode and Account.level >= int(mode.unlock) and not mode.get("soon", false):
			return mode
	return MODES[0]


# --- Actions -----------------------------------------------------------------

func _on_mode_pressed(mode: Dictionary) -> void:
	Settings.vibrate()
	Account.select_mode(mode.id)


func _on_claim_daily() -> void:
	if Account.claim_daily():
		Settings.vibrate(50)
		UiTheme.toast("+%d coins" % Account.DAILY_REWARD)


func _on_play() -> void:
	Settings.vibrate(40)
	Account.select_mode(_current_mode().id)
	var d := PlayDialog.new()
	d.name = "PlayDialog"
	d.closed.connect(func() -> void: _play.grab_focus())
	add_child(d)


## The gun store's catalogue (buying happens at the store in the city).
func _open_shop() -> void:
	if has_node("ShopDialog"):
		return
	var d := ShopDialog.new()
	d.name = "ShopDialog"
	d.browse_only = true
	add_child(d)


func _coming_soon(item: String) -> void:
	UiTheme.toast("%s is coming soon" % item)


func _open_settings() -> void:
	var d := SettingsDialog.new()
	d.name = "SettingsDialog"
	d.closed.connect(func() -> void: _play.grab_focus())
	d.sign_out_requested.connect(func() -> void:
		Account.sign_out()
		SceneLoader.go_to(LOGIN))
	add_child(d)
