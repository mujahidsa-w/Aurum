extends Control
## Placeholder for the game itself, so the lobby -> loading -> game -> lobby
## flow works end to end. The real level replaces this scene.

const LOBBY := "res://scenes/lobby/lobby.tscn"


func _ready() -> void:
	add_child(AurumBackground.new())
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(center)

	var v := VBoxContainer.new()
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_theme_constant_override("separation", 24)
	center.add_child(v)

	var mode_name := Account.selected_mode.capitalize()
	v.add_child(UiTheme.label(mode_name.to_upper(), "TitleLabel", HORIZONTAL_ALIGNMENT_CENTER))
	var runner := Runners.get_runner(Account.selected_runner)
	v.add_child(UiTheme.label("Runner: %s" % runner.name, "GoldLabel", HORIZONTAL_ALIGNMENT_CENTER))
	v.add_child(UiTheme.label("Gameplay goes here. It is the next thing we build.", "MutedLabel",
			HORIZONTAL_ALIGNMENT_CENTER))
	var back := UiTheme.button("Back to lobby", "PrimaryButton", func() -> void: SceneLoader.go_to(LOBBY))
	back.name = "BackButton"
	back.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	v.add_child(back)
	back.grab_focus.call_deferred()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		SceneLoader.go_to(LOBBY)
