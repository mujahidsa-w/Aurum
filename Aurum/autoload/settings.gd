extends Node
## Player options, saved on the device.

signal changed

const PATH := "user://settings.cfg"
const QUALITY_NAMES := ["Low", "Medium", "High"]
const QUALITY_3D_SCALE := [0.67, 0.85, 1.0]

var music_volume: float = 0.8
var sfx_volume: float = 0.8
var quality: int = 1
var vibration: bool = true
var last_server: String = ""


func _ready() -> void:
	if not OS.has_feature("mobile"):
		quality = 2
	load_settings()
	apply()


func load_settings() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(PATH) != OK:
		return
	music_volume = clampf(float(cfg.get_value("audio", "music", music_volume)), 0.0, 1.0)
	sfx_volume = clampf(float(cfg.get_value("audio", "sfx", sfx_volume)), 0.0, 1.0)
	quality = clampi(int(cfg.get_value("graphics", "quality", quality)), 0, QUALITY_NAMES.size() - 1)
	vibration = bool(cfg.get_value("controls", "vibration", vibration))
	last_server = str(cfg.get_value("online", "last_server", last_server))


func save_settings() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("audio", "music", music_volume)
	cfg.set_value("audio", "sfx", sfx_volume)
	cfg.set_value("graphics", "quality", quality)
	cfg.set_value("controls", "vibration", vibration)
	cfg.set_value("online", "last_server", last_server)
	cfg.save(PATH)


func apply() -> void:
	_set_bus("Music", music_volume)
	_set_bus("SFX", sfx_volume)
	get_tree().root.scaling_3d_scale = QUALITY_3D_SCALE[quality]
	changed.emit()


func set_and_save(key: String, value: Variant) -> void:
	set(key, value)
	apply()
	save_settings()


## Short buzz on phones, when the player allows it.
func vibrate(ms: int = 30) -> void:
	if vibration and OS.has_feature("mobile"):
		Input.vibrate_handheld(ms)


func _set_bus(bus_name: String, volume: float) -> void:
	var idx := AudioServer.get_bus_index(bus_name)
	if idx == -1:
		AudioServer.add_bus()
		idx = AudioServer.bus_count - 1
		AudioServer.set_bus_name(idx, bus_name)
		AudioServer.set_bus_send(idx, "Master")
	AudioServer.set_bus_volume_db(idx, linear_to_db(maxf(volume, 0.0001)))
	AudioServer.set_bus_mute(idx, volume <= 0.001)
