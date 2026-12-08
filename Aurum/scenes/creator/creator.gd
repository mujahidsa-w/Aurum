extends Control
## Character creator: body (man / woman), look, height, with a live 3D preview.
## Opens after the first sign-in, and from the lobby to edit the character.

var _look: Dictionary = {}
var _editing: bool = false

var _stage: CharacterStage
var _gender_buttons := {}
var _look_box: HBoxContainer
var _height: HSlider
var _height_label: Label
var _anim_buttons := {}


func _ready() -> void:
	_editing = Account.has_character()
	_look = Account.character.duplicate() if _editing else Characters.DEFAULT.duplicate()

	add_child(AurumBackground.new())
	var m := MarginContainer.new()
	m.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(m)
	UiTheme.apply_safe_area(m, 40)

	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 30)
	m.add_child(h)

	var panel := PanelContainer.new()
	panel.theme_type_variation = &"GlassPanel"
	panel.custom_minimum_size = Vector2(620, 0)
	h.add_child(panel)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 22)
	panel.add_child(v)

	v.add_child(UiTheme.label("EDIT CHARACTER" if _editing else "CREATE YOUR CHARACTER", "HeaderLabel"))
	var who := UiTheme.label(Account.display_name, "GoldLabel")
	who.add_theme_font_size_override("font_size", 34)
	v.add_child(who)

	# Body
	v.add_child(UiTheme.label("BODY", "MutedLabel"))
	var gender_row := HBoxContainer.new()
	gender_row.add_theme_constant_override("separation", 14)
	var group := ButtonGroup.new()
	for g in [["male", "Man"], ["female", "Woman"]]:
		var b := _toggle(g[1], group, _on_gender.bind(g[0]))
		b.name = "Gender_" + g[0]
		gender_row.add_child(b)
		_gender_buttons[g[0]] = b
	v.add_child(gender_row)

	# Look (base person)
	v.add_child(UiTheme.label("LOOK", "MutedLabel"))
	_look_box = HBoxContainer.new()
	_look_box.add_theme_constant_override("separation", 14)
	v.add_child(_look_box)

	# Height
	var hl := HBoxContainer.new()
	hl.add_child(UiTheme.label("HEIGHT", "MutedLabel"))
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hl.add_child(sp)
	_height_label = UiTheme.label("", "GoldLabel")
	hl.add_child(_height_label)
	v.add_child(hl)
	_height = HSlider.new()
	_height.name = "HeightSlider"
	_height.min_value = Characters.MIN_HEIGHT
	_height.max_value = Characters.MAX_HEIGHT
	_height.step = 0.01
	_height.custom_minimum_size = Vector2(0, 44)
	_height.value_changed.connect(_on_height)
	v.add_child(_height)

	# Preview animation
	v.add_child(UiTheme.label("PREVIEW", "MutedLabel"))
	var anim_row := HBoxContainer.new()
	anim_row.add_theme_constant_override("separation", 14)
	var agroup := ButtonGroup.new()
	for a in [["idle", "Stand"], ["walk", "Walk"], ["dance", "Dance"]]:
		var b := _toggle(a[1], agroup, _on_anim.bind(a[0]))
		b.name = "Anim_" + a[0]
		anim_row.add_child(b)
		_anim_buttons[a[0]] = b
	v.add_child(anim_row)

	var fill := Control.new()
	fill.size_flags_vertical = Control.SIZE_EXPAND_FILL
	v.add_child(fill)

	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 14)
	if _editing:
		var cancel := UiTheme.button("Cancel", "", _leave)
		cancel.name = "CancelButton"
		cancel.custom_minimum_size = Vector2(200, 96)
		actions.add_child(cancel)
	var done := UiTheme.button("SAVE" if _editing else "START", "PrimaryButton", _on_done)
	done.name = "DoneButton"
	done.custom_minimum_size = Vector2(0, 96)
	done.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	actions.add_child(done)
	v.add_child(actions)

	_stage = CharacterStage.new()
	_stage.name = "CharacterStage"
	_stage.look = _look
	_stage.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(_stage)

	(_anim_buttons["idle"] as Button).set_pressed_no_signal(true)
	_refresh()


func _unhandled_input(event: InputEvent) -> void:
	if _editing and event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		_leave()


func _toggle(text: String, group: ButtonGroup, cb: Callable) -> Button:
	var b := UiTheme.button(text, "CardButton", cb)
	b.toggle_mode = true
	b.button_group = group
	b.custom_minimum_size = Vector2(0, 76)
	b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return b


func _refresh() -> void:
	for g in _gender_buttons:
		(_gender_buttons[g] as Button).set_pressed_no_signal(g == _look.gender)

	for c in _look_box.get_children():
		_look_box.remove_child(c)
		c.queue_free()
	var group := ButtonGroup.new()
	for base in Characters.bases_for(_look.gender):
		var b := _toggle(str(base.label), group, _on_base.bind(str(base.id)))
		b.name = "Base_" + str(base.id)
		b.set_pressed_no_signal(base.id == _look.base)
		_look_box.add_child(b)

	_height.set_value_no_signal(_look.height)
	_stage.show_look(_look)
	_height_label.text = "%d cm" % roundi(_base_height_cm() * float(_look.height))


## Real height of the scanned person, so the label shows true numbers.
func _base_height_cm() -> float:
	return _stage.human.body_height_cm() if _stage and _stage.human else 175.0


func _on_gender(g: String) -> void:
	if _look.gender == g:
		return
	_look.gender = g
	_look.base = Characters.bases_for(g)[0].id
	Settings.vibrate(15)
	_refresh()


func _on_base(id: String) -> void:
	_look.base = id
	Settings.vibrate(15)
	_refresh()


func _on_height(value: float) -> void:
	_look.height = value
	_height_label.text = "%d cm" % roundi(_base_height_cm() * value)
	_stage.show_look(_look)


func _on_anim(anim: String) -> void:
	for a in _anim_buttons:
		(_anim_buttons[a] as Button).set_pressed_no_signal(a == anim)
	_stage.play(anim)


func _on_done() -> void:
	Account.save_character(_look)
	Settings.vibrate(40)
	_leave()


func _leave() -> void:
	SceneLoader.go_home()
