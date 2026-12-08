class_name CurrencyIcon
extends Control
## Small drawn icon: a gold coin or a blue gem. No image files needed.

enum Kind { COIN, GEM }

var kind: Kind = Kind.COIN


func _init(k: Kind = Kind.COIN, px: int = 36) -> void:
	kind = k
	custom_minimum_size = Vector2(px, px)
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func _draw() -> void:
	var c := size * 0.5
	var r := minf(size.x, size.y) * 0.5
	if kind == Kind.COIN:
		draw_circle(c, r, UiTheme.GOLD_DARK)
		draw_circle(c, r * 0.82, UiTheme.GOLD)
		draw_circle(c, r * 0.52, UiTheme.GOLD_LIGHT, false, maxf(2.0, r * 0.12), true)
	else:
		var pts := PackedVector2Array([
			c + Vector2(0, -r), c + Vector2(r * 0.85, -r * 0.2),
			c + Vector2(0, r), c + Vector2(-r * 0.85, -r * 0.2),
		])
		draw_colored_polygon(pts, UiTheme.GEM)
		var top := PackedVector2Array([
			c + Vector2(0, -r), c + Vector2(r * 0.85, -r * 0.2),
			c + Vector2(0, -r * 0.05), c + Vector2(-r * 0.85, -r * 0.2),
		])
		draw_colored_polygon(top, UiTheme.GEM.lightened(0.45))
