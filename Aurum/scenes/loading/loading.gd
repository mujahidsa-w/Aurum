extends Control
## Loading screen: logo, progress bar, percentage and rotating tips.

const TIPS := [
	"Hold Shift, or push the stick all the way, to run.",
	"Host a city and friends on the same Wi-Fi can join you.",
	"The Aurum Bank faces the plaza. Remember the way.",
	"Claim your daily reward in the lobby every day.",
	"Press G, or tap Dance, to show off in the plaza.",
	"The police station is on the west side of town.",
]

var _bar: ProgressBar
var _percent: Label
var _status: Label
var _tip: Label
var _dots: float = 0.0


func _ready() -> void:
	add_child(AurumBackground.new())

	var m := MarginContainer.new()
	m.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(m)
	UiTheme.apply_safe_area(m, 80)

	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 18)
	m.add_child(v)

	var top := Control.new()
	top.size_flags_vertical = Control.SIZE_EXPAND_FILL
	v.add_child(top)
	var logo := UiTheme.make_logo(150)
	v.add_child(logo)
	var mid := Control.new()
	mid.size_flags_vertical = Control.SIZE_EXPAND_FILL
	v.add_child(mid)

	_tip = UiTheme.label("", "MutedLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_tip.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(_tip)

	var row := HBoxContainer.new()
	_status = UiTheme.label("Loading", "SmallLabel")
	_status.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(_status)
	_percent = UiTheme.label("0%", "GoldLabel", HORIZONTAL_ALIGNMENT_RIGHT)
	row.add_child(_percent)
	v.add_child(row)

	_bar = ProgressBar.new()
	_bar.name = "ProgressBar"
	_bar.max_value = 1.0
	_bar.step = 0.0
	_bar.show_percentage = false
	_bar.custom_minimum_size = Vector2(0, 16)
	v.add_child(_bar)

	_show_tip()
	var timer := Timer.new()
	timer.wait_time = 3.5
	timer.autostart = true
	timer.timeout.connect(_show_tip)
	add_child(timer)

	SceneLoader.progress_changed.connect(_on_progress)
	SceneLoader.load_failed.connect(_on_failed)
	SceneLoader.begin_load()


func _process(delta: float) -> void:
	_dots = fmod(_dots + delta * 2.0, 4.0)
	if _status.text.begins_with("Loading"):
		_status.text = "Loading" + ".".repeat(int(_dots))


func _on_progress(value: float) -> void:
	_bar.value = value
	_percent.text = "%d%%" % int(round(value * 100.0))


func _on_failed(_path: String) -> void:
	_status.text = "Something went wrong. Please restart the game."
	_status.theme_type_variation = &"ErrorLabel"


func _show_tip() -> void:
	var tip: String = TIPS[randi() % TIPS.size()]
	_tip.modulate.a = 0.0
	_tip.text = "TIP:  " + tip
	create_tween().tween_property(_tip, "modulate:a", 1.0, 0.4)
