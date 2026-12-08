class_name CombatHud
extends Control
## Health, ammo and aiming on screen: a crosshair while the gun is out, a
## mark when our shot lands, a red edge when we are hurt, and a countdown
## while we are down.

var _cross: Control
var _hit_mark: Label
var _panel: PanelContainer
var _health: ProgressBar
var _health_label: Label
var _ammo: Label
var _armor: ProgressBar
var _hurt: ColorRect
var _down_panel: PanelContainer
var _down_label: Label
var _hit_time: float = 0.0
var _hurt_time: float = 0.0


func setup(touch: bool) -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

	_hurt = ColorRect.new()
	_hurt.name = "HurtFlash"
	_hurt.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_hurt.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var shader := Shader.new()
	shader.code = """
shader_type canvas_item;
uniform float strength = 0.0;
void fragment() {
	float d = distance(UV, vec2(0.5)) * 1.45;
	COLOR = vec4(0.75, 0.02, 0.02, smoothstep(0.35, 1.0, d) * strength);
}
"""
	var mat := ShaderMaterial.new()
	mat.shader = shader
	_hurt.material = mat
	add_child(_hurt)

	_cross = Control.new()
	_cross.name = "Crosshair"
	_cross.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	_cross.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_cross.draw.connect(_draw_cross)
	_cross.visible = false
	add_child(_cross)

	_hit_mark = UiTheme.label("✕", "HeaderLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_hit_mark.name = "HitMarker"
	_hit_mark.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	_hit_mark.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_hit_mark.grow_vertical = Control.GROW_DIRECTION_BOTH
	_hit_mark.modulate = Color(1, 0.35, 0.3, 0)
	_hit_mark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_hit_mark)

	_panel = PanelContainer.new()
	_panel.name = "CombatPanel"
	_panel.theme_type_variation = "GlassPanel"
	_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if touch:
		_panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
		_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
		_panel.offset_bottom = -36
	else:
		_panel.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT)
		_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
		_panel.offset_right = -28
		_panel.offset_bottom = -36
	_panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
	add_child(_panel)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 22)
	_panel.add_child(row)
	var hv := VBoxContainer.new()
	hv.add_theme_constant_override("separation", 2)
	row.add_child(hv)
	_health_label = UiTheme.label("Health 100", "SmallLabel")
	_health_label.name = "HealthLabel"
	hv.add_child(_health_label)
	_health = ProgressBar.new()
	_health.name = "HealthBar"
	_health.max_value = Weapons.MAX_HEALTH
	_health.show_percentage = false
	_health.custom_minimum_size = Vector2(260, 16)
	_health.add_theme_stylebox_override("background", UiTheme.box(Color(0, 0, 0, 0.45), 8))
	_health.add_theme_stylebox_override("fill", UiTheme.box(UiTheme.SUCCESS, 8))
	hv.add_child(_health)
	_armor = ProgressBar.new()
	_armor.name = "ArmorBar"
	_armor.max_value = Weapons.MAX_ARMOR
	_armor.show_percentage = false
	_armor.custom_minimum_size = Vector2(260, 8)
	_armor.add_theme_stylebox_override("background", UiTheme.box(Color(0, 0, 0, 0.45), 4))
	_armor.add_theme_stylebox_override("fill", UiTheme.box(Color(0.45, 0.7, 1.0), 4))
	hv.add_child(_armor)
	_ammo = UiTheme.label("", "GoldLabel")
	_ammo.name = "AmmoLabel"
	_ammo.custom_minimum_size.x = 150
	_ammo.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_ammo.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	row.add_child(_ammo)

	_down_panel = PanelContainer.new()
	_down_panel.name = "DownPanel"
	_down_panel.add_theme_stylebox_override("panel", UiTheme.box(Color(0.35, 0.02, 0.02, 0.85), 16, 0, Color.BLACK, 34, 16))
	_down_panel.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	_down_panel.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_down_panel.grow_vertical = Control.GROW_DIRECTION_BOTH
	_down_panel.offset_top = 120
	_down_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_down_panel.visible = false
	add_child(_down_panel)
	_down_label = UiTheme.label("", "HeaderLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_down_label.name = "DownLabel"
	_down_panel.add_child(_down_label)


func update(delta: float, armed: bool, aiming: bool, in_car: bool) -> void:
	var me: Dictionary = Net.players.get(Net.local_id, {})
	if me.is_empty():
		return
	var has_side := str(me.get("role", "")) != ""
	var hp := int(me.get("hp", Weapons.MAX_HEALTH))
	var down := bool(me.get("down", false))
	_panel.visible = has_side and not in_car and not me.get("jailed", false)
	_health.value = lerpf(_health.value, hp, 1.0 - exp(-10.0 * delta))
	var armor := int(me.get("armor", 0))
	_health_label.text = "Health %d" % hp + (" · Armour %d" % armor if armor > 0 else "")
	_armor.value = armor
	_armor.visible = armor > 0
	var fill := UiTheme.SUCCESS if hp > 60 else (UiTheme.GOLD if hp > 30 else UiTheme.DANGER)
	(_health.get_theme_stylebox("fill") as StyleBoxFlat).bg_color = fill
	if Game.reloading():
		_ammo.text = "Reloading…"
	elif armed:
		var g := Game.current_gun_stats()
		_ammo.text = "%s  %d / %d" % [g.name, Game.ammo, int(g.mag)]
	else:
		_ammo.text = "Q: gun" if not Controls.use_touch() else ""
	_ammo.visible = has_side

	_cross.visible = armed and not down and not in_car
	_cross.scale = Vector2.ONE * (0.8 if aiming else 1.0)
	_cross.queue_redraw()

	_down_panel.visible = down
	if down:
		var left := maxi(0, int(ceil((Game.down_end_ms - Time.get_ticks_msec()) / 1000.0)))
		_down_label.text = ("DOWN · back at the station in %d s" if me.role == "cop" \
				else "DOWN · on your feet in %d s (unless arrested)") % left

	_hit_time = maxf(0.0, _hit_time - delta)
	_hit_mark.modulate.a = _hit_time / 0.25
	_hurt_time = maxf(0.0, _hurt_time - delta)
	var low := 0.35 if hp <= 30 and has_side else 0.0
	(_hurt.material as ShaderMaterial).set_shader_parameter("strength", maxf(low, _hurt_time / 0.6) if has_side else 0.0)


## Our shot landed.
func show_hit() -> void:
	_hit_time = 0.25


## We were hit.
func show_hurt() -> void:
	_hurt_time = 0.6


func _draw_cross() -> void:
	var c := Color(1, 1, 1, 0.9)
	var shadow := Color(0, 0, 0, 0.5)
	for off in [Vector2(1, 1), Vector2.ZERO]:
		var col: Color = shadow if off != Vector2.ZERO else c
		for d in [Vector2.UP, Vector2.DOWN, Vector2.LEFT, Vector2.RIGHT]:
			_cross.draw_line(d * 7 + off, d * 17 + off, col, 2.5, true)
		_cross.draw_circle(off, 2.0, col)
