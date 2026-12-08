extends Control
## Main lobby: profile and currencies, mode selection, 3D character preview,
## daily reward, navigation and the PLAY button.

const LOGIN := "res://scenes/login/login.tscn"
const RUN := "res://scenes/run/run.tscn"

const MODES := [
	{"id": "solo", "name": "Solo Run", "desc": "Grab the gold and escape.", "unlock": 1},
	{"id": "daily", "name": "Daily Heist", "desc": "A new route every day.", "unlock": 1},
	{"id": "ranked", "name": "Ranked", "desc": "Climb the leaderboard.", "unlock": 5},
]

var _name_label: Label
var _level_label: Label
var _xp_bar: ProgressBar
var _coins: Label
var _gems: Label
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
	var stage := CharacterStage.new()
	stage.name = "CharacterStage"
	stage.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	stage.size_flags_stretch_ratio = 1.6
	middle.add_child(stage)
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

	_coins = _currency_chip(bar, CurrencyIcon.Kind.COIN)
	_gems = _currency_chip(bar, CurrencyIcon.Kind.GEM)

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
	nv.add_child(UiTheme.label("Welcome to Aurum", "GoldLabel"))
	var body := UiTheme.label("Early build. New runners, maps and events are on the way.", "SmallLabel")
	body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	nv.add_child(body)
	v.add_child(news)
	return v


func _build_bottom_bar() -> HBoxContainer:
	var bar := HBoxContainer.new()
	bar.add_theme_constant_override("separation", 16)
	for item in ["Shop", "Runners", "Missions", "Friends"]:
		var b := UiTheme.button(item, "", _coming_soon.bind(item))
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


func _currency_chip(parent: Control, kind: CurrencyIcon.Kind) -> Label:
	var chip := PanelContainer.new()
	chip.theme_type_variation = &"ChipPanel"
	chip.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 10)
	chip.add_child(h)
	h.add_child(CurrencyIcon.new(kind, 36))
	var l := UiTheme.label("0", "GoldLabel")
	l.custom_minimum_size = Vector2(110, 0)
	if kind == CurrencyIcon.Kind.GEM:
		l.add_theme_color_override("font_color", UiTheme.GEM)
	h.add_child(l)
	parent.add_child(chip)
	return l


# --- State -------------------------------------------------------------------

func _refresh() -> void:
	_name_label.text = Account.display_name
	_avatar_letter.text = Account.display_name.left(1).to_upper()
	_level_label.text = "Lv. %d" % Account.level
	_xp_bar.max_value = Account.xp_to_next_level()
	_xp_bar.value = Account.xp
	_coins.text = _format_number(Account.coins)
	_gems.text = _format_number(Account.gems)

	var can_claim := Account.can_claim_daily()
	_daily_button.disabled = not can_claim
	_daily_button.text = "Claim" if can_claim else "Come back tomorrow"

	for mode in MODES:
		var b: Button = _mode_buttons[mode.id]
		var locked: bool = Account.level < int(mode.unlock)
		b.disabled = locked
		var title := b.find_child("Title", true, false) as Label
		var desc := b.find_child("Desc", true, false) as Label
		title.modulate = Color(1, 1, 1, 0.45) if locked else Color.WHITE
		desc.text = ("Locked · reach level %d" % mode.unlock) if locked else str(mode.desc)
		b.set_pressed_no_signal(mode.id == Account.selected_mode and not locked)
	var current := _current_mode()
	_play.tooltip_text = current.name


func _current_mode() -> Dictionary:
	for mode in MODES:
		if mode.id == Account.selected_mode and Account.level >= int(mode.unlock):
			return mode
	return MODES[0]


static func _format_number(n: int) -> String:
	var s := str(n)
	var out := ""
	while s.length() > 3:
		out = "," + s.right(3) + out
		s = s.left(s.length() - 3)
	return s + out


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
	SceneLoader.go_to(RUN)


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
