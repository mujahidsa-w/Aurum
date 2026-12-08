class_name CurrencyChip
extends PanelContainer
## Rounded chip with a coin or gem icon and an amount.

var kind: CurrencyIcon.Kind = CurrencyIcon.Kind.COIN
var _label: Label


func _init(k: CurrencyIcon.Kind = CurrencyIcon.Kind.COIN) -> void:
	kind = k


func _ready() -> void:
	theme_type_variation = &"ChipPanel"
	size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 10)
	add_child(h)
	h.add_child(CurrencyIcon.new(kind, 36))
	_label = UiTheme.label("0", "GoldLabel")
	_label.custom_minimum_size = Vector2(110, 0)
	if kind == CurrencyIcon.Kind.GEM:
		_label.add_theme_color_override("font_color", UiTheme.GEM)
	h.add_child(_label)


func set_amount(n: int) -> void:
	_label.text = format_number(n)


static func format_number(n: int) -> String:
	var s := str(n)
	var out := ""
	while s.length() > 3:
		out = "," + s.right(3) + out
		s = s.left(s.length() - 3)
	return s + out
