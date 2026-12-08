class_name SettingsDialog
extends Control
## Modal settings window: audio, graphics, vibration, account.

signal closed
signal sign_out_requested


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP

	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.65)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	dim.gui_input.connect(func(e: InputEvent) -> void:
		if e is InputEventMouseButton and e.pressed:
			close())
	add_child(dim)

	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(center)

	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(760, 0)
	center.add_child(card)

	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 22)
	card.add_child(v)

	var head := HBoxContainer.new()
	head.add_child(UiTheme.label("Settings", "HeaderLabel"))
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(spacer)
	var x := UiTheme.button("Close", "GhostButton", close)
	x.name = "CloseButton"
	head.add_child(x)
	v.add_child(head)

	v.add_child(_slider_row("Music", Settings.music_volume, "music_volume"))
	v.add_child(_slider_row("Sound effects", Settings.sfx_volume, "sfx_volume"))

	var gfx := OptionButton.new()
	for q in Settings.QUALITY_NAMES:
		gfx.add_item(q)
	gfx.selected = Settings.quality
	gfx.custom_minimum_size = Vector2(260, 0)
	gfx.item_selected.connect(func(i: int) -> void: Settings.set_and_save("quality", i))
	v.add_child(_row("Graphics", gfx))

	var vib := CheckButton.new()
	vib.button_pressed = Settings.vibration
	vib.toggled.connect(func(on: bool) -> void: Settings.set_and_save("vibration", on))
	v.add_child(_row("Vibration", vib))

	v.add_child(HSeparator.new())

	var who := "Playing as guest: %s" % Account.display_name if Account.is_guest \
			else "Signed in as %s" % Account.display_name
	v.add_child(UiTheme.label(who, "MutedLabel"))
	if Account.is_guest:
		var note := UiTheme.label("Guest progress is saved on this device only.", "MutedLabel")
		note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		v.add_child(note)
	var out := UiTheme.button("Sign out", "", func() -> void: sign_out_requested.emit())
	out.name = "SignOutButton"
	out.add_theme_color_override("font_color", UiTheme.DANGER)
	v.add_child(out)

	var ver := UiTheme.label("Aurum v%s" % ProjectSettings.get_setting("application/config/version", "0.1.0"),
			"MutedLabel", HORIZONTAL_ALIGNMENT_CENTER)
	ver.add_theme_font_size_override("font_size", 18)
	v.add_child(ver)

	var credit := UiTheme.label("3D people: Renderpeople · Cars: Daniel Zhabotinsky · Pistol, AK-47, gold, money, trees, street props and animations: Sketchfab artists (CC BY 4.0)", "MutedLabel", HORIZONTAL_ALIGNMENT_CENTER)
	credit.add_theme_font_size_override("font_size", 16)
	v.add_child(credit)

	card.pivot_offset = card.size * 0.5
	modulate.a = 0.0
	create_tween().tween_property(self, "modulate:a", 1.0, 0.15)
	x.grab_focus.call_deferred()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		close()


func close() -> void:
	closed.emit()
	queue_free()


func _slider_row(text: String, value: float, key: String) -> Control:
	var s := HSlider.new()
	s.min_value = 0.0
	s.max_value = 1.0
	s.step = 0.05
	s.value = value
	s.custom_minimum_size = Vector2(320, 40)
	s.value_changed.connect(func(val: float) -> void: Settings.set_and_save(key, val))
	return _row(text, s)


func _row(text: String, control: Control) -> HBoxContainer:
	var h := HBoxContainer.new()
	var l := UiTheme.label(text)
	l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(l)
	control.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	h.add_child(control)
	return h
