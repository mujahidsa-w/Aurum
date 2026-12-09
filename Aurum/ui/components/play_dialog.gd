class_name PlayDialog
extends Control
## Choose how to enter the city: host it for friends, join a friend's or a
## server's address, or practise alone.

signal closed

var _address: LineEdit
var _status: Label
var _buttons: Array[Button] = []


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP

	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.65)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(dim)
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(center)
	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(780, 0)
	center.add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 20)
	card.add_child(v)

	var head := HBoxContainer.new()
	head.add_child(UiTheme.label("Enter the city", "HeaderLabel"))
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(spacer)
	var x := UiTheme.button("Close", "GhostButton", close)
	x.name = "CloseButton"
	head.add_child(x)
	v.add_child(head)

	var host := UiTheme.button("Host a city", "PrimaryButton", _on_host)
	host.name = "HostButton"
	host.custom_minimum_size.y = 96
	v.add_child(host)
	var host_note := UiTheme.label("Friends on the same Wi-Fi join with your address.", "MutedLabel")
	host_note.add_theme_font_size_override("font_size", 20)
	v.add_child(host_note)

	v.add_child(HSeparator.new())
	v.add_child(UiTheme.label("Join a city", "MutedLabel"))
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 14)
	_address = LineEdit.new()
	_address.name = "AddressField"
	_address.placeholder_text = "Server address, e.g. 192.168.1.20 or game.example.com:24680"
	_address.text = Settings.last_server
	_address.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_address.text_submitted.connect(func(_t: String) -> void: _on_join())
	row.add_child(_address)
	var join := UiTheme.button("Join", "", _on_join)
	join.name = "JoinButton"
	join.custom_minimum_size.x = 170
	row.add_child(join)
	v.add_child(row)

	var practice := UiTheme.button("Practice alone (offline)", "GhostButton", _on_practice)
	practice.name = "PracticeButton"
	v.add_child(practice)

	_status = UiTheme.label("", "ErrorLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_status.name = "StatusLabel"
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(_status)

	_buttons = [host, join, practice]
	Net.joined.connect(_on_joined)
	Net.join_failed.connect(_on_failed)
	host.grab_focus.call_deferred()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		close()


func close() -> void:
	Net.leave()
	closed.emit()
	queue_free()


func _on_host() -> void:
	var err := Net.host()
	if err != "":
		_show(err, true)


func _on_join() -> void:
	var address := _address.text.strip_edges()
	var err := Net.join(address)
	if err != "":
		_show(err, true)
		return
	Settings.last_server = address
	Settings.save_settings()
	_busy(true)
	_show("Connecting to %s..." % address, false)


func _on_practice() -> void:
	Net.play_offline()


func _on_joined() -> void:
	Settings.vibrate(40)
	# Stop listening, then leave without closing the connection.
	Net.joined.disconnect(_on_joined)
	Net.join_failed.disconnect(_on_failed)
	SceneLoader.go_to_city()


func _on_failed(reason: String) -> void:
	_busy(false)
	_show(reason, true)


func _busy(on: bool) -> void:
	for b in _buttons:
		b.disabled = on


func _show(text: String, error: bool) -> void:
	_status.theme_type_variation = &"ErrorLabel" if error else &"MutedLabel"
	_status.text = text
