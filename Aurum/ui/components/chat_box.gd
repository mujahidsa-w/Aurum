class_name ChatBox
extends Control
## City chat, bottom left: the last lines (they fade after a while) and a
## line to type in. T or Enter opens it; start a line with /c for clan chat.

const LINES := 7
const SHOW_FOR := 12.0             ## seconds a line stays before fading

var _log: VBoxContainer
var _field: LineEdit
var _ages := {}                    ## Label -> seconds shown
var _touch := false


func setup(touch: bool) -> void:
	_touch = touch


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

	var box := VBoxContainer.new()
	box.name = "ChatBox"
	box.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
	box.grow_vertical = Control.GROW_DIRECTION_BEGIN
	box.offset_left = 28
	box.offset_bottom = -330 if _touch else -40
	box.custom_minimum_size = Vector2(640, 0)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_theme_constant_override("separation", 6)
	add_child(box)
	_log = VBoxContainer.new()
	_log.name = "ChatLog"
	_log.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_log.add_theme_constant_override("separation", 2)
	box.add_child(_log)
	_field = LineEdit.new()
	_field.name = "ChatField"
	_field.placeholder_text = "Say something · /c for your clan"
	_field.max_length = Social.MAX_CHAT
	_field.visible = false
	_field.text_submitted.connect(_submit)
	_field.focus_exited.connect(func() -> void: if _field.visible: close())
	box.add_child(_field)

	Social.message.connect(add_line)


func typing() -> bool:
	return _field.visible


func open(prefix: String = "") -> void:
	_field.visible = true
	_field.text = prefix
	_field.grab_focus()
	_field.caret_column = prefix.length()
	for l in _log.get_children():
		_ages[l] = 0.0


func close() -> void:
	_field.visible = false
	_field.text = ""
	_field.release_focus()


func _submit(text: String) -> void:
	if text.strip_edges() != "":
		Social.send_chat(text)
	close()


func _unhandled_input(event: InputEvent) -> void:
	if _field.visible and event.is_action_pressed("ui_cancel"):
		close()
		get_viewport().set_input_as_handled()


func add_line(_from_id: int, from_name: String, text: String, kind: String) -> void:
	var l := UiTheme.label("", "SmallLabel")
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size.x = 640
	l.add_theme_font_size_override("font_size", 22)
	l.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.8))
	l.add_theme_constant_override("outline_size", 6)
	match kind:
		"system":
			l.text = text
			l.modulate = Color(0.75, 0.78, 0.85)
		"clan":
			l.text = "(clan) %s: %s" % [from_name, text]
			l.modulate = Color(0.55, 1.0, 0.6)
		_:
			l.text = "%s: %s" % [from_name, text]
	_log.add_child(l)
	_ages[l] = 0.0
	while _log.get_child_count() > LINES:
		var old := _log.get_child(0)
		_ages.erase(old)
		old.free()


func _process(delta: float) -> void:
	for l in _ages:
		_ages[l] += delta
		var a: float = 1.0 if _field.visible else clampf(1.0 - (_ages[l] - SHOW_FOR) / 2.0, 0.0, 1.0)
		(l as Label).modulate.a = a
