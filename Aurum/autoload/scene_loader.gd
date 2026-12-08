extends Node
## Moves between screens: fades out, shows the loading screen while the next
## scene loads on a background thread, then fades into it.

signal progress_changed(value: float)
signal load_failed(path: String)

const LOADING_SCENE := "res://scenes/loading/loading.tscn"
const MIN_LOADING_TIME := 1.4
const FADE_TIME := 0.25

var target_path: String = ""
var busy: bool = false

var _active: bool = false
var _finishing: bool = false
var _elapsed: float = 0.0
var _real: float = 0.0
var _shown: float = 0.0
var _fade: ColorRect


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	var layer := CanvasLayer.new()
	layer.layer = 128
	add_child(layer)
	_fade = ColorRect.new()
	_fade.color = Color("0b0a10")
	_fade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_fade.modulate.a = 0.0
	layer.add_child(_fade)


## Go to a scene through the loading screen.
func go_to(path: String) -> void:
	if busy:
		return
	busy = true
	target_path = path
	await _fade_to(1.0)
	get_tree().change_scene_to_file(LOADING_SCENE)
	await get_tree().process_frame
	await _fade_to(0.0)


## Go straight to a scene with only a fade (for small, already-loaded screens).
func swap_to(path: String) -> void:
	if busy:
		return
	busy = true
	await _fade_to(1.0)
	get_tree().change_scene_to_file(path)
	await get_tree().process_frame
	await _fade_to(0.0)
	busy = false


## Called by the loading screen once it is on screen.
func begin_load() -> void:
	_elapsed = 0.0
	_real = 0.0
	_shown = 0.0
	_finishing = false
	var err := ResourceLoader.load_threaded_request(target_path, "PackedScene", true)
	if err != OK:
		_fail()
		return
	_active = true


func _process(delta: float) -> void:
	if not _active:
		return
	_elapsed += delta
	var progress := []
	var status := ResourceLoader.load_threaded_get_status(target_path, progress)
	match status:
		ResourceLoader.THREAD_LOAD_IN_PROGRESS:
			_real = float(progress[0])
		ResourceLoader.THREAD_LOAD_LOADED:
			_real = 1.0
		_:
			_fail()
			return
	# Never run ahead of the real load, and never flash by too fast to read.
	var cap := minf(_real, _elapsed / MIN_LOADING_TIME)
	_shown = move_toward(_shown, cap, delta * 1.6)
	progress_changed.emit(_shown)
	if status == ResourceLoader.THREAD_LOAD_LOADED and _shown >= 1.0 and not _finishing:
		_finishing = true
		_active = false
		_finish()


func _finish() -> void:
	var scene := ResourceLoader.load_threaded_get(target_path) as PackedScene
	await _fade_to(1.0)
	get_tree().change_scene_to_packed(scene)
	await get_tree().process_frame
	await _fade_to(0.0)
	busy = false


func _fail() -> void:
	_active = false
	busy = false
	push_error("Could not load scene: %s" % target_path)
	load_failed.emit(target_path)


func _fade_to(alpha: float) -> void:
	_fade.mouse_filter = Control.MOUSE_FILTER_STOP if alpha > 0.0 else Control.MOUSE_FILTER_IGNORE
	var tw := create_tween()
	tw.tween_property(_fade, "modulate:a", alpha, FADE_TIME)
	await tw.finished
	if alpha <= 0.0:
		_fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
