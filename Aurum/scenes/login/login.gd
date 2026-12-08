extends Control
## Sign in / create account / play as guest.

const LOBBY := "res://scenes/lobby/lobby.tscn"

var _register_mode: bool = false

var _title: Label
var _name: LineEdit
var _password: LineEdit
var _confirm: LineEdit
var _remember: CheckBox
var _error: Label
var _submit: Button
var _switch: Button
var _switch_hint: Label


func _ready() -> void:
	add_child(AurumBackground.new())

	var m := MarginContainer.new()
	m.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(m)
	UiTheme.apply_safe_area(m, 64)

	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 60)
	m.add_child(h)

	# Left: logo and welcome text
	var left := VBoxContainer.new()
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.alignment = BoxContainer.ALIGNMENT_CENTER
	left.add_theme_constant_override("separation", 26)
	left.add_child(UiTheme.make_logo(150))
	var welcome := UiTheme.label("The vault is open. Grab the gold and run.", "MutedLabel",
			HORIZONTAL_ALIGNMENT_CENTER)
	welcome.add_theme_font_size_override("font_size", 28)
	left.add_child(welcome)
	h.add_child(left)

	# Right: the form card
	var right := CenterContainer.new()
	right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(right)
	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(680, 0)
	right.add_child(card)

	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 18)
	card.add_child(v)

	_title = UiTheme.label("", "HeaderLabel")
	v.add_child(_title)

	_name = _field("Player name", false)
	_name.name = "NameField"
	_name.max_length = Account.MAX_NAME
	v.add_child(_name)
	_password = _field("Password", true)
	_password.name = "PasswordField"
	v.add_child(_password)
	_confirm = _field("Confirm password", true)
	_confirm.name = "ConfirmField"
	v.add_child(_confirm)

	_remember = CheckBox.new()
	_remember.text = "Keep me signed in"
	_remember.button_pressed = true
	v.add_child(_remember)

	_error = UiTheme.label("", "ErrorLabel")
	_error.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_error.visible = false
	v.add_child(_error)

	_submit = UiTheme.button("", "PrimaryButton", _on_submit)
	_submit.name = "SubmitButton"
	v.add_child(_submit)

	var sw := HBoxContainer.new()
	sw.alignment = BoxContainer.ALIGNMENT_CENTER
	_switch_hint = UiTheme.label("", "MutedLabel")
	sw.add_child(_switch_hint)
	_switch = UiTheme.button("", "GhostButton", _toggle_mode)
	_switch.name = "SwitchButton"
	_switch.add_theme_color_override("font_color", UiTheme.GOLD)
	sw.add_child(_switch)
	v.add_child(sw)

	v.add_child(_divider("or"))

	var guest := UiTheme.button("Play as guest", "", _on_guest)
	guest.name = "GuestButton"
	v.add_child(guest)

	_name.text_submitted.connect(func(_t: String) -> void: _password.grab_focus())
	_password.text_submitted.connect(func(_t: String) -> void:
		if _register_mode:
			_confirm.grab_focus()
		else:
			_on_submit())
	_confirm.text_submitted.connect(func(_t: String) -> void: _on_submit())

	_apply_mode()
	if not OS.has_feature("mobile"):
		_name.grab_focus.call_deferred()


func _apply_mode() -> void:
	_title.text = "Create account" if _register_mode else "Sign in"
	_submit.text = "CREATE ACCOUNT" if _register_mode else "SIGN IN"
	_switch_hint.text = "Already have an account?" if _register_mode else "New here?"
	_switch.text = "Sign in" if _register_mode else "Create account"
	_confirm.visible = _register_mode
	_show_error("")


func _toggle_mode() -> void:
	_register_mode = not _register_mode
	_apply_mode()


func _on_submit() -> void:
	var err: String
	if _register_mode:
		err = Account.register(_name.text, _password.text, _confirm.text, _remember.button_pressed)
	else:
		err = Account.sign_in(_name.text, _password.text, _remember.button_pressed)
	if err != "":
		_show_error(err)
		Settings.vibrate(60)
		_shake(_submit.get_parent().get_parent())
		return
	_enter_lobby()


func _on_guest() -> void:
	Account.play_as_guest()
	_enter_lobby()


func _enter_lobby() -> void:
	_submit.disabled = true
	SceneLoader.go_to(LOBBY)


func _show_error(text: String) -> void:
	_error.text = text
	_error.visible = text != ""


func _field(placeholder: String, secret: bool) -> LineEdit:
	var e := LineEdit.new()
	e.placeholder_text = placeholder
	e.secret = secret
	e.custom_minimum_size = Vector2(0, 68)
	e.virtual_keyboard_type = LineEdit.KEYBOARD_TYPE_PASSWORD if secret else LineEdit.KEYBOARD_TYPE_DEFAULT
	return e


func _divider(text: String) -> HBoxContainer:
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 16)
	var a := HSeparator.new()
	a.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(a)
	h.add_child(UiTheme.label(text, "MutedLabel"))
	var b := HSeparator.new()
	b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(b)
	return h


func _shake(c: Control) -> void:
	var x := c.position.x
	var tw := create_tween()
	for d in [-14.0, 12.0, -8.0, 5.0, 0.0]:
		tw.tween_property(c, "position:x", x + d, 0.05)
