extends Node
## Aurum's visual style. Builds the theme in code, applies it to the whole
## app, and offers small helpers (labels, buttons, logo, toasts, safe area).

const GOLD := Color("f5c542")
const GOLD_LIGHT := Color("ffe08a")
const GOLD_DARK := Color("a87a12")
const BG := Color("0b0a10")
const BG_2 := Color("14121c")
const PANEL := Color("1b1826")
const PANEL_LIGHT := Color("262236")
const LINE := Color("3a3450")
const TEXT := Color("f4efe3")
const MUTED := Color("9a93a8")
const DANGER := Color("ff6b6b")
const SUCCESS := Color("5ee59a")
const GEM := Color("57d8ff")

const FONT_NAMES := [
	"Noto Sans", "Noto Sans Arabic", "Segoe UI", "Roboto",
	"SF Pro Display", "Helvetica Neue", "Arial", "sans-serif",
]

var theme: Theme
var font: SystemFont
var font_bold: SystemFont
var _toast_layer: CanvasLayer
var _toast: Control


func _ready() -> void:
	theme = _build_theme()
	get_tree().root.theme = theme
	_toast_layer = CanvasLayer.new()
	_toast_layer.layer = 120
	add_child(_toast_layer)


# --- Style helpers -----------------------------------------------------------

static func box(bg: Color, radius: int = 16, border: int = 0,
		border_color: Color = Color.TRANSPARENT, pad_h: int = 24, pad_v: int = 14) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.set_corner_radius_all(radius)
	sb.set_border_width_all(border)
	sb.border_color = border_color
	sb.content_margin_left = pad_h
	sb.content_margin_right = pad_h
	sb.content_margin_top = pad_v
	sb.content_margin_bottom = pad_v
	sb.anti_aliasing = true
	return sb


func _build_theme() -> Theme:
	var t := Theme.new()

	font = SystemFont.new()
	font.font_names = PackedStringArray(FONT_NAMES)
	font_bold = SystemFont.new()
	font_bold.font_names = PackedStringArray(FONT_NAMES)
	font_bold.font_weight = 700
	t.default_font = font
	t.default_font_size = 30

	# Labels
	t.set_color("font_color", "Label", TEXT)
	_label_variation(t, "TitleLabel", 60, TEXT, true)
	_label_variation(t, "HeaderLabel", 40, TEXT, true)
	_label_variation(t, "GoldLabel", 30, GOLD, true)
	_label_variation(t, "MutedLabel", 24, MUTED, false)
	_label_variation(t, "ErrorLabel", 24, DANGER, false)
	_label_variation(t, "SmallLabel", 22, TEXT, false)

	# Default button
	t.set_stylebox("normal", "Button", box(PANEL_LIGHT, 14, 2, LINE))
	t.set_stylebox("hover", "Button", box(PANEL_LIGHT.lightened(0.06), 14, 2, GOLD_DARK))
	t.set_stylebox("pressed", "Button", box(PANEL, 14, 2, GOLD))
	t.set_stylebox("hover_pressed", "Button", box(PANEL, 14, 2, GOLD))
	t.set_stylebox("disabled", "Button", box(PANEL, 14, 2, LINE))
	t.set_stylebox("focus", "Button", box(Color.TRANSPARENT, 14, 3, GOLD))
	t.set_color("font_color", "Button", TEXT)
	t.set_color("font_hover_color", "Button", GOLD_LIGHT)
	t.set_color("font_pressed_color", "Button", GOLD)
	t.set_color("font_hover_pressed_color", "Button", GOLD)
	t.set_color("font_focus_color", "Button", TEXT)
	t.set_color("font_disabled_color", "Button", MUTED)
	t.set_font("font", "Button", font_bold)

	# Big gold call-to-action button
	t.set_type_variation("PrimaryButton", "Button")
	t.set_stylebox("normal", "PrimaryButton", box(GOLD, 18, 0, Color.TRANSPARENT, 40, 18))
	t.set_stylebox("hover", "PrimaryButton", box(GOLD_LIGHT, 18, 0, Color.TRANSPARENT, 40, 18))
	t.set_stylebox("pressed", "PrimaryButton", box(GOLD_DARK, 18, 0, Color.TRANSPARENT, 40, 18))
	t.set_stylebox("hover_pressed", "PrimaryButton", box(GOLD_DARK, 18, 0, Color.TRANSPARENT, 40, 18))
	t.set_stylebox("disabled", "PrimaryButton", box(PANEL_LIGHT, 18, 0, Color.TRANSPARENT, 40, 18))
	t.set_stylebox("focus", "PrimaryButton", box(Color.TRANSPARENT, 18, 3, TEXT))
	for c in ["font_color", "font_hover_color", "font_pressed_color", "font_hover_pressed_color", "font_focus_color"]:
		t.set_color(c, "PrimaryButton", BG)
	t.set_font_size("font_size", "PrimaryButton", 38)

	# Text-only button
	t.set_type_variation("GhostButton", "Button")
	var flat := box(Color.TRANSPARENT, 12, 0, Color.TRANSPARENT, 12, 8)
	for s in ["normal", "hover", "pressed", "hover_pressed", "disabled"]:
		t.set_stylebox(s, "GhostButton", flat)
	t.set_stylebox("focus", "GhostButton", box(Color.TRANSPARENT, 12, 2, GOLD_DARK, 12, 8))
	t.set_color("font_color", "GhostButton", MUTED)
	t.set_color("font_hover_color", "GhostButton", GOLD)
	t.set_color("font_pressed_color", "GhostButton", GOLD_LIGHT)
	t.set_color("font_focus_color", "GhostButton", MUTED)
	t.set_font_size("font_size", "GhostButton", 26)

	# Selectable card (toggle button)
	t.set_type_variation("CardButton", "Button")
	t.set_stylebox("normal", "CardButton", box(PANEL, 18, 2, LINE, 28, 20))
	t.set_stylebox("hover", "CardButton", box(PANEL_LIGHT, 18, 2, GOLD_DARK, 28, 20))
	t.set_stylebox("pressed", "CardButton", box(PANEL_LIGHT, 18, 3, GOLD, 28, 20))
	t.set_stylebox("hover_pressed", "CardButton", box(PANEL_LIGHT, 18, 3, GOLD_LIGHT, 28, 20))
	t.set_stylebox("disabled", "CardButton", box(BG_2, 18, 2, LINE, 28, 20))
	t.set_stylebox("focus", "CardButton", box(Color.TRANSPARENT, 18, 2, GOLD_DARK, 28, 20))
	t.set_color("font_pressed_color", "CardButton", TEXT)
	t.set_color("font_hover_pressed_color", "CardButton", TEXT)

	# Text fields
	t.set_stylebox("normal", "LineEdit", box(BG_2, 12, 2, LINE, 20, 14))
	t.set_stylebox("focus", "LineEdit", box(Color.TRANSPARENT, 12, 2, GOLD, 20, 14))
	t.set_stylebox("read_only", "LineEdit", box(BG, 12, 2, LINE, 20, 14))
	t.set_color("font_color", "LineEdit", TEXT)
	t.set_color("font_placeholder_color", "LineEdit", MUTED)
	t.set_color("caret_color", "LineEdit", GOLD)
	t.set_color("selection_color", "LineEdit", Color(GOLD, 0.35))

	# Panels
	t.set_stylebox("panel", "PanelContainer", box(PANEL, 24, 1, LINE, 32, 28))
	t.set_type_variation("GlassPanel", "PanelContainer")
	t.set_stylebox("panel", "GlassPanel", box(Color(PANEL, 0.82), 22, 1, LINE, 24, 18))
	t.set_type_variation("ChipPanel", "PanelContainer")
	t.set_stylebox("panel", "ChipPanel", box(Color(BG_2, 0.9), 30, 2, LINE, 20, 8))

	# Progress bars
	t.set_stylebox("background", "ProgressBar", box(BG_2, 10, 1, LINE, 0, 0))
	t.set_stylebox("fill", "ProgressBar", box(GOLD, 10, 0, Color.TRANSPARENT, 0, 0))
	t.set_color("font_color", "ProgressBar", TEXT)
	t.set_font_size("font_size", "ProgressBar", 20)

	# Sliders
	t.set_stylebox("slider", "HSlider", box(LINE, 6, 0, Color.TRANSPARENT, 0, 5))
	t.set_stylebox("grabber_area", "HSlider", box(GOLD, 6, 0, Color.TRANSPARENT, 0, 5))
	t.set_stylebox("grabber_area_highlight", "HSlider", box(GOLD_LIGHT, 6, 0, Color.TRANSPARENT, 0, 5))

	# Check buttons / boxes
	for type in ["CheckButton", "CheckBox"]:
		t.set_stylebox("normal", type, box(Color.TRANSPARENT, 10, 0, Color.TRANSPARENT, 4, 6))
		t.set_stylebox("hover", type, box(Color.TRANSPARENT, 10, 0, Color.TRANSPARENT, 4, 6))
		t.set_stylebox("pressed", type, box(Color.TRANSPARENT, 10, 0, Color.TRANSPARENT, 4, 6))
		t.set_stylebox("hover_pressed", type, box(Color.TRANSPARENT, 10, 0, Color.TRANSPARENT, 4, 6))
		t.set_stylebox("focus", type, box(Color.TRANSPARENT, 10, 2, GOLD_DARK, 4, 6))
		t.set_color("font_color", type, TEXT)
		t.set_color("font_pressed_color", type, TEXT)
		t.set_color("font_hover_color", type, GOLD_LIGHT)
		t.set_color("font_hover_pressed_color", type, GOLD_LIGHT)
		t.set_font("font", type, font)

	# Drop-down menus
	t.set_stylebox("panel", "PopupMenu", box(PANEL, 14, 2, LINE, 10, 10))
	t.set_stylebox("hover", "PopupMenu", box(PANEL_LIGHT, 10, 0, Color.TRANSPARENT, 10, 6))
	t.set_color("font_color", "PopupMenu", TEXT)
	t.set_color("font_hover_color", "PopupMenu", GOLD)
	t.set_font_size("font_size", "PopupMenu", 28)

	return t


func _label_variation(t: Theme, name: String, size: int, color: Color, bold: bool) -> void:
	t.set_type_variation(name, "Label")
	t.set_font_size("font_size", name, size)
	t.set_color("font_color", name, color)
	if bold:
		t.set_font("font", name, font_bold)


# --- Builders ----------------------------------------------------------------

func label(text: String, variation: String = "", align: HorizontalAlignment = HORIZONTAL_ALIGNMENT_LEFT) -> Label:
	var l := Label.new()
	l.text = text
	l.theme_type_variation = StringName(variation)
	l.horizontal_alignment = align
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	return l


func button(text: String, variation: String = "", callback: Callable = Callable()) -> Button:
	var b := Button.new()
	b.text = text
	b.theme_type_variation = StringName(variation)
	b.focus_mode = Control.FOCUS_ALL
	if callback.is_valid():
		b.pressed.connect(callback)
	return b


## The gold "AURUM" word mark with a small tagline underneath.
func make_logo(size: int = 140, tagline: String = "RUN  ·  STEAL  ·  SHINE") -> VBoxContainer:
	var v := VBoxContainer.new()
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_theme_constant_override("separation", int(size * 0.06))

	var spaced := FontVariation.new()
	spaced.base_font = font_bold
	spaced.spacing_glyph = int(size * 0.12)

	var word := Label.new()
	word.text = "AURUM"
	word.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var ls := LabelSettings.new()
	ls.font = spaced
	ls.font_size = size
	ls.font_color = GOLD
	ls.outline_size = maxi(2, size / 18)
	ls.outline_color = GOLD_DARK
	ls.shadow_size = maxi(4, size / 10)
	ls.shadow_color = Color(GOLD, 0.25)
	ls.shadow_offset = Vector2.ZERO
	word.label_settings = ls
	v.add_child(word)

	if tagline != "":
		var tag := label(tagline, "MutedLabel", HORIZONTAL_ALIGNMENT_CENTER)
		tag.add_theme_font_size_override("font_size", maxi(18, size / 6))
		v.add_child(tag)
	return v


## On phones, keeps UI out of notches and rounded corners.
func apply_safe_area(m: MarginContainer, base: int = 32) -> void:
	var s := safe_insets(m)
	m.add_theme_constant_override("margin_left", base + int(s.x))
	m.add_theme_constant_override("margin_top", base + int(s.y))
	m.add_theme_constant_override("margin_right", base + int(s.z))
	m.add_theme_constant_override("margin_bottom", base + int(s.w))


## How far a phone's notch, rounded corners and home bar reach into the screen,
## in canvas units: (left, top, right, bottom). The two sides get the same
## inset, as a landscape phone can be turned either way round. Zero on PC.
func safe_insets(c: CanvasItem) -> Vector4:
	if not OS.has_feature("mobile") or not c.is_inside_tree():
		return Vector4.ZERO
	var safe := DisplayServer.get_display_safe_area()
	var win := DisplayServer.window_get_size()
	if win.x <= 0 or win.y <= 0 or safe.size.x <= 0:
		return Vector4.ZERO
	var view := c.get_viewport_rect().size
	var sx := view.x / win.x
	var sy := view.y / win.y
	var side := maxf(safe.position.x, win.x - safe.end.x) * sx
	return Vector4(side, safe.position.y * sy, side, (win.y - safe.end.y) * sy)


## Keep a full-screen control inside the safe area (now, when the window
## changes, and once more after the phone has laid out its screen).
func keep_in_safe_area(c: Control) -> void:
	var fit := func() -> void:
		if not is_instance_valid(c):
			return
		var s := safe_insets(c)
		c.offset_left = s.x
		c.offset_top = s.y
		c.offset_right = -s.z
		c.offset_bottom = -s.w
	fit.call()
	c.get_viewport().size_changed.connect(fit)
	c.get_tree().create_timer(0.6).timeout.connect(fit)


## Short message that fades in near the bottom of the screen.
func toast(text: String) -> void:
	if is_instance_valid(_toast):
		_toast.queue_free()
	var holder := VBoxContainer.new()
	holder.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	holder.alignment = BoxContainer.ALIGNMENT_END
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", box(Color(PANEL_LIGHT, 0.96), 30, 2, GOLD_DARK, 36, 16))
	panel.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	panel.add_child(label(text, "", HORIZONTAL_ALIGNMENT_CENTER))
	holder.add_child(panel)
	var spacer := Control.new()
	spacer.custom_minimum_size = Vector2(0, 170)
	spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	holder.add_child(spacer)
	_toast_layer.add_child(holder)
	_toast = holder

	holder.modulate.a = 0.0
	var tw := holder.create_tween()
	tw.tween_property(holder, "modulate:a", 1.0, 0.2)
	tw.tween_interval(1.8)
	tw.tween_property(holder, "modulate:a", 0.0, 0.35)
	tw.tween_callback(holder.queue_free)
