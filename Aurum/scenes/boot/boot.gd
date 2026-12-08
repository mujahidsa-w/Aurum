extends Control
## First screen: the Aurum logo, then the login screen (or the lobby when the
## player is still signed in).

const LOGIN := "res://scenes/login/login.tscn"
const LOBBY := "res://scenes/lobby/lobby.tscn"


func _ready() -> void:
	add_child(AurumBackground.new())

	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(center)
	var logo := UiTheme.make_logo(180)
	center.add_child(logo)

	logo.modulate.a = 0.0
	var tw := create_tween()
	tw.tween_property(logo, "modulate:a", 1.0, 0.7).set_trans(Tween.TRANS_SINE)
	tw.tween_interval(0.9)
	await tw.finished
	SceneLoader.go_to(LOBBY if Account.logged_in else LOGIN)
