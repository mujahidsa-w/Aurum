class_name TouchControls
extends Control
## On-screen controls for phones and tablets. The left half of the screen is
## a floating stick (it appears where the thumb lands; push it far to run),
## the right half turns the camera, plus Jump and Dance buttons.

signal look_dragged(delta_px: Vector2)
signal jump_pressed
signal dance_pressed
signal action_down
signal action_up
signal gun_pressed
signal fire_pressed
signal reload_pressed

const STICK_RADIUS := 130.0
const RUN_AT := 0.85              ## stick pushed past this runs

var move := Vector2.ZERO          ## x right, y forward
var running := false
var action_button: Button
var fire_button: Button
var gun_button: Button
var reload_button: Button
var jump_button: Button           ## the brake while driving (held)
var dance_button: Button

var _stick_finger: int = -1
var _stick_origin := Vector2.ZERO
var _look_finger: int = -1
var _look_last := Vector2.ZERO
var _base: Panel
var _knob: Panel


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_PASS

	_base = Panel.new()
	_base.size = Vector2.ONE * STICK_RADIUS * 2
	_base.add_theme_stylebox_override("panel", UiTheme.box(Color(1, 1, 1, 0.08), int(STICK_RADIUS), 3, Color(1, 1, 1, 0.25)))
	_base.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_base)
	_knob = Panel.new()
	_knob.size = Vector2.ONE * 110
	_knob.add_theme_stylebox_override("panel", UiTheme.box(Color(UiTheme.GOLD, 0.55), 55))
	_knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_knob)
	_show_stick(false)

	var buttons := VBoxContainer.new()
	buttons.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
	buttons.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	buttons.grow_vertical = Control.GROW_DIRECTION_BEGIN
	buttons.offset_right = -60
	buttons.offset_bottom = -60
	buttons.add_theme_constant_override("separation", 22)
	add_child(buttons)
	# Held while cracking, grabbing, arresting; shown only when there is
	# something to do (see set_action).
	action_button = UiTheme.button("Action", "PrimaryButton")
	action_button.name = "TouchAction"
	action_button.custom_minimum_size = Vector2(190, 120)
	action_button.focus_mode = Control.FOCUS_NONE
	action_button.visible = false
	action_button.button_down.connect(func() -> void: action_down.emit())
	action_button.button_up.connect(func() -> void: action_up.emit())
	buttons.add_child(action_button)
	# Fire sits higher up, where the right thumb rests while turning.
	fire_button = UiTheme.button("Fire", "PrimaryButton")
	fire_button.name = "TouchFire"
	fire_button.custom_minimum_size = Vector2(170, 170)
	fire_button.focus_mode = Control.FOCUS_NONE
	fire_button.visible = false
	fire_button.add_theme_stylebox_override("normal", UiTheme.box(Color(0.75, 0.1, 0.08, 0.75), 85))
	fire_button.add_theme_stylebox_override("pressed", UiTheme.box(Color(1.0, 0.2, 0.15, 0.9), 85))
	fire_button.button_down.connect(func() -> void: fire_pressed.emit())
	fire_button.set_anchors_and_offsets_preset(Control.PRESET_CENTER_RIGHT)
	fire_button.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	fire_button.offset_right = -300
	fire_button.offset_top = -200
	fire_button.offset_bottom = -30
	add_child(fire_button)
	gun_button = UiTheme.button("Gun", "GhostButton")
	gun_button.name = "TouchGun"
	gun_button.custom_minimum_size = Vector2(190, 84)
	gun_button.focus_mode = Control.FOCUS_NONE
	gun_button.button_down.connect(func() -> void: gun_pressed.emit())
	buttons.add_child(gun_button)
	# Reload: under Fire.
	reload_button = UiTheme.button("Reload", "GhostButton")
	reload_button.name = "TouchReload"
	reload_button.custom_minimum_size = Vector2(150, 84)
	reload_button.focus_mode = Control.FOCUS_NONE
	reload_button.visible = false
	reload_button.button_down.connect(func() -> void: reload_pressed.emit())
	reload_button.set_anchors_and_offsets_preset(Control.PRESET_CENTER_RIGHT)
	reload_button.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	reload_button.offset_right = -310
	reload_button.offset_top = 10
	reload_button.offset_bottom = 94
	add_child(reload_button)
	for item in [["Dance", dance_pressed], ["Jump", jump_pressed]]:
		var b := UiTheme.button(item[0], "GhostButton" if item[0] == "Dance" else "PrimaryButton")
		b.name = "Touch" + item[0]
		b.custom_minimum_size = Vector2(190, 120 if item[0] == "Jump" else 84)
		b.focus_mode = Control.FOCUS_NONE
		var sig: Signal = item[1]
		b.button_down.connect(func() -> void: sig.emit())
		buttons.add_child(b)
		if item[0] == "Jump":
			jump_button = b
		else:
			dance_button = b


func _gui_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var t := event as InputEventScreenTouch
		if t.pressed:
			if t.position.x < size.x * 0.5 and _stick_finger == -1:
				_stick_finger = t.index
				_stick_origin = t.position
				_show_stick(true)
				_update_stick(t.position)
			elif t.position.x >= size.x * 0.5 and _look_finger == -1:
				_look_finger = t.index
				_look_last = t.position
		else:
			if t.index == _stick_finger:
				_stick_finger = -1
				move = Vector2.ZERO
				running = false
				_show_stick(false)
			elif t.index == _look_finger:
				_look_finger = -1
		accept_event()
	elif event is InputEventScreenDrag:
		var d := event as InputEventScreenDrag
		if d.index == _stick_finger:
			_update_stick(d.position)
		elif d.index == _look_finger:
			look_dragged.emit(d.position - _look_last)
			_look_last = d.position
		accept_event()


func set_armed(on: bool, can_arm: bool) -> void:
	fire_button.visible = on
	reload_button.visible = on
	gun_button.visible = can_arm
	gun_button.text = "Holster" if on else "Gun"


## In a car the Jump button is the brake (held) and Dance is hidden.
func set_driving(on: bool) -> void:
	jump_button.text = "Brake" if on else "Jump"
	dance_button.visible = not on


func set_action(text: String) -> void:
	action_button.visible = text != ""
	if text != "":
		action_button.text = text


func _update_stick(pos: Vector2) -> void:
	var offset := (pos - _stick_origin).limit_length(STICK_RADIUS)
	var v := offset / STICK_RADIUS
	move = Vector2(v.x, -v.y)
	running = v.length() > RUN_AT
	_base.position = _stick_origin - _base.size * 0.5
	_knob.position = _stick_origin + offset - _knob.size * 0.5


func _show_stick(on: bool) -> void:
	_base.visible = on
	_knob.visible = on
