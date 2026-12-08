class_name AurumBackground
extends Control
## Dark backdrop with a soft gold glow, a vignette and slowly rising gold dust.

var _dust: CPUParticles2D


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

	var base := ColorRect.new()
	base.color = UiTheme.BG
	_fill(base)

	_fill(_radial(Vector2(0.5, 0.42), [0.0, 1.0],
			[Color(UiTheme.GOLD, 0.17), Color(UiTheme.GOLD, 0.0)]))
	_fill(_radial(Vector2(0.5, 0.5), [0.55, 1.0],
			[Color(0, 0, 0, 0.0), Color(0, 0, 0, 0.6)]))

	_dust = CPUParticles2D.new()
	_dust.amount = 70
	_dust.lifetime = 9.0
	_dust.preprocess = 9.0
	_dust.emission_shape = CPUParticles2D.EMISSION_SHAPE_RECTANGLE
	_dust.direction = Vector2(0, -1)
	_dust.spread = 25.0
	_dust.gravity = Vector2(0, -8)
	_dust.initial_velocity_min = 20.0
	_dust.initial_velocity_max = 60.0
	_dust.scale_amount_min = 0.12
	_dust.scale_amount_max = 0.4
	_dust.texture = _dot_texture()
	var ramp := Gradient.new()
	ramp.offsets = PackedFloat32Array([0.0, 0.2, 1.0])
	ramp.colors = PackedColorArray([Color(UiTheme.GOLD, 0.0), Color(UiTheme.GOLD_LIGHT, 0.8), Color(UiTheme.GOLD, 0.0)])
	_dust.color_ramp = ramp
	add_child(_dust)

	resized.connect(_place_dust)
	_place_dust()


func _place_dust() -> void:
	_dust.position = Vector2(size.x * 0.5, size.y + 20.0)
	_dust.emission_rect_extents = Vector2(size.x * 0.5, 10.0)


func _fill(c: Control) -> void:
	c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(c)


func _radial(center: Vector2, offsets: Array, colors: Array) -> TextureRect:
	var g := Gradient.new()
	g.offsets = PackedFloat32Array(offsets)
	g.colors = PackedColorArray(colors)
	var tex := GradientTexture2D.new()
	tex.gradient = g
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = center
	tex.fill_to = Vector2(center.x + 0.5, center.y)
	tex.width = 256
	tex.height = 256
	var r := TextureRect.new()
	r.texture = tex
	r.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	r.stretch_mode = TextureRect.STRETCH_SCALE
	return r


static func _dot_texture() -> GradientTexture2D:
	var g := Gradient.new()
	g.offsets = PackedFloat32Array([0.0, 1.0])
	g.colors = PackedColorArray([Color.WHITE, Color(1, 1, 1, 0)])
	var tex := GradientTexture2D.new()
	tex.gradient = g
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = Vector2(0.5, 0.5)
	tex.fill_to = Vector2(1.0, 0.5)
	tex.width = 32
	tex.height = 32
	return tex
