class_name ShopDialog
extends Control
## The gun store's window: what it sells, prices, and what we already have.
## In the city (at the counter) the Buy buttons ask the server, which takes
## the city cash. From the lobby (`browse_only`) it is just the catalogue.

signal closed

var browse_only := false

var _list: VBoxContainer
var _cash: Label
var _status: Label


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.65)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(dim)
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(center)
	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(900, 0)
	center.add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 18)
	card.add_child(v)

	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", 12)
	head.add_child(UiTheme.label("GUN STORE", "TitleLabel"))
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(spacer)
	_cash = UiTheme.label("", "GoldLabel")
	_cash.name = "ShopCash"
	head.add_child(_cash)
	var x := UiTheme.button("Close", "GhostButton", close)
	x.name = "ShopCloseButton"
	head.add_child(x)
	v.add_child(head)

	_list = VBoxContainer.new()
	_list.add_theme_constant_override("separation", 12)
	v.add_child(_list)
	var how := UiTheme.label("Paid in city cash: robbers earn it by stashing gold, cops by making arrests. "
			+ "What you buy stays yours on this server. Q switches between your guns.", "SmallLabel")
	how.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(how)
	_status = UiTheme.label("", "GoldLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_status.name = "ShopStatus"
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(_status)

	if not browse_only:
		Game.notice.connect(_on_notice)
		Game.player_changed.connect(func(id: int) -> void:
			if id == Net.local_id: _rebuild())
	_rebuild()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel") or event.is_action_pressed("menu"):
		get_viewport().set_input_as_handled()
		close()


func close() -> void:
	closed.emit()
	queue_free()


func _on_notice(text: String) -> void:
	_status.text = text


func _rebuild() -> void:
	for c in _list.get_children():
		c.queue_free()
	var me: Dictionary = {} if browse_only else Net.players.get(Net.local_id, {})
	_cash.text = "" if browse_only else "Cash $" + CurrencyChip.format_number(int(me.get("cash", 0)))
	_list.add_child(_row("pistol", me))
	for item in Shop.ITEMS:
		_list.add_child(_row(item, me))


func _row(item: String, me: Dictionary) -> Control:
	var panel := PanelContainer.new()
	panel.theme_type_variation = &"GlassPanel"
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 18)
	panel.add_child(h)
	var text := VBoxContainer.new()
	text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	text.add_child(UiTheme.label(Shop.item_name(item), "HeaderLabel"))
	var d := UiTheme.label(Shop.describe(item), "SmallLabel")
	d.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	text.add_child(d)
	h.add_child(text)
	var price := Shop.price(item)
	h.add_child(UiTheme.label("Free" if price == 0 else "$" + CurrencyChip.format_number(price), "GoldLabel"))
	var b := UiTheme.button("Buy", "PrimaryButton", func() -> void:
		_status.text = ""
		Game.buy(item))
	b.name = "Buy_" + item
	b.custom_minimum_size = Vector2(170, 0)
	if item == "pistol":
		b.text = "Everyone has one"
		b.disabled = true
	elif browse_only:
		b.text = "In the city"
		b.disabled = true
	else:
		var why := Shop.can_buy(me, item)
		if why == "You already have it.":
			b.text = "Owned"
		elif why == "Your armour is already full.":
			b.text = "Full"
		b.disabled = why != ""
		b.tooltip_text = why
	h.add_child(b)
	return panel
