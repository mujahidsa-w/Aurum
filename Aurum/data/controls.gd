class_name Controls
## Keyboard and gamepad actions for playing in the city, added at runtime so
## they live next to the code that uses them.

const ACTIONS := {
	"move_forward": [KEY_W, KEY_UP],
	"move_back": [KEY_S, KEY_DOWN],
	"move_left": [KEY_A, KEY_LEFT],
	"move_right": [KEY_D, KEY_RIGHT],
	"sprint": [KEY_SHIFT],
	"jump": [KEY_SPACE],
	"dance": [KEY_G],
	"interact": [KEY_E],
	"menu": [KEY_ESCAPE],
	"chat": [KEY_T, KEY_ENTER],
	"gun": [KEY_Q],
	"reload": [KEY_R],
	"fire": [],
	"aim": [],
}

const MOUSE_BUTTONS := {
	"fire": MOUSE_BUTTON_LEFT,
	"aim": MOUSE_BUTTON_RIGHT,
}

const PAD_AXES := {
	"move_forward": [JOY_AXIS_LEFT_Y, -1.0],
	"move_back": [JOY_AXIS_LEFT_Y, 1.0],
	"move_left": [JOY_AXIS_LEFT_X, -1.0],
	"move_right": [JOY_AXIS_LEFT_X, 1.0],
}

const PAD_BUTTONS := {
	"jump": JOY_BUTTON_A,
	"sprint": JOY_BUTTON_LEFT_STICK,
	"dance": JOY_BUTTON_Y,
	"interact": JOY_BUTTON_X,
	"menu": JOY_BUTTON_START,
	"fire": JOY_BUTTON_RIGHT_SHOULDER,
	"aim": JOY_BUTTON_LEFT_SHOULDER,
	"gun": JOY_BUTTON_DPAD_UP,
	"reload": JOY_BUTTON_B,
}


static func ensure() -> void:
	for action in ACTIONS:
		if InputMap.has_action(action):
			continue
		InputMap.add_action(action, 0.2)
		for key in ACTIONS[action]:
			var e := InputEventKey.new()
			e.physical_keycode = key
			InputMap.action_add_event(action, e)
		if PAD_AXES.has(action):
			var j := InputEventJoypadMotion.new()
			j.axis = PAD_AXES[action][0]
			j.axis_value = PAD_AXES[action][1]
			InputMap.action_add_event(action, j)
		if MOUSE_BUTTONS.has(action):
			var m := InputEventMouseButton.new()
			m.button_index = MOUSE_BUTTONS[action]
			InputMap.action_add_event(action, m)
		if PAD_BUTTONS.has(action):
			var b := InputEventJoypadButton.new()
			b.button_index = PAD_BUTTONS[action]
			InputMap.action_add_event(action, b)


## Tests and screenshots: show the phone controls on a PC.
static var force_touch := false


## True on phones and tablets: show the on-screen stick and buttons.
static func use_touch() -> bool:
	return force_touch or OS.has_feature("mobile") or OS.has_feature("web_android") or OS.has_feature("web_ios")
