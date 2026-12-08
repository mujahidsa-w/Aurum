class_name HeistHud
extends Control
## Cops-and-robbers screen layer: choose a side, your role and goal, the bank
## alarm, the "Hold E" prompt with its progress, and a feed of city events.

var prompt_text: String = ""      ## current action, "" when none (touch button uses it)

var _role_title: Label
var _goal: Label
var _loot: Label
var _wanted: Label
var _alarm: PanelContainer
var _prompt: PanelContainer
var _prompt_label: Label
var _progress: ProgressBar
var _feed: VBoxContainer
var _speedo: PanelContainer
var _speed_label: Label
var _car_label: Label
var _picker: Control
var _picker_note: Label
var _flash: float = 0.0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE

	# Role and goal, under the status chip on the left.
	var side := PanelContainer.new()
	side.name = "RolePanel"
	side.theme_type_variation = "GlassPanel"
	side.position = Vector2(28, 150)
	side.custom_minimum_size = Vector2(430, 0)
	side.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(side)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 4)
	side.add_child(v)
	_role_title = UiTheme.label("", "HeaderLabel")
	_role_title.name = "RoleTitle"
	v.add_child(_role_title)
	_goal = UiTheme.label("", "SmallLabel")
	_goal.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	v.add_child(_goal)
	_loot = UiTheme.label("", "GoldLabel")
	_loot.name = "LootLabel"
	v.add_child(_loot)
	_wanted = UiTheme.label("", "ErrorLabel")
	_wanted.name = "WantedLabel"
	v.add_child(_wanted)

	# Alarm banner, top centre.
	_alarm = PanelContainer.new()
	_alarm.name = "AlarmBanner"
	_alarm.add_theme_stylebox_override("panel", UiTheme.box(Color(0.75, 0.08, 0.06, 0.92), 14, 0, Color.BLACK, 30, 12))
	_alarm.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
	_alarm.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_alarm.offset_top = 140
	_alarm.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_alarm.add_child(UiTheme.label("ALARM · THE AURUM BANK IS BEING ROBBED", "HeaderLabel", HORIZONTAL_ALIGNMENT_CENTER))
	_alarm.visible = false
	add_child(_alarm)

	# Prompt with a progress bar, bottom centre.
	_prompt = PanelContainer.new()
	_prompt.name = "ActionPrompt"
	_prompt.theme_type_variation = "GlassPanel"
	_prompt.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_prompt.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_prompt.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_prompt.offset_bottom = -150
	_prompt.custom_minimum_size = Vector2(520, 0)
	_prompt.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var pv := VBoxContainer.new()
	pv.add_theme_constant_override("separation", 10)
	_prompt.add_child(pv)
	_prompt_label = UiTheme.label("", "HeaderLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_prompt_label.name = "PromptLabel"
	pv.add_child(_prompt_label)
	_progress = ProgressBar.new()
	_progress.name = "ActionProgress"
	_progress.show_percentage = false
	_progress.custom_minimum_size = Vector2(0, 14)
	_progress.max_value = 1.0
	pv.add_child(_progress)
	_prompt.visible = false
	add_child(_prompt)

	# Speedometer while driving, bottom centre.
	_speedo = PanelContainer.new()
	_speedo.name = "Speedometer"
	_speedo.theme_type_variation = "GlassPanel"
	_speedo.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	_speedo.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_speedo.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_speedo.offset_bottom = -36
	_speedo.custom_minimum_size = Vector2(300, 0)
	_speedo.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sv := VBoxContainer.new()
	sv.add_theme_constant_override("separation", 0)
	_speedo.add_child(sv)
	_speed_label = UiTheme.label("0 km/h", "TitleLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_speed_label.name = "SpeedLabel"
	sv.add_child(_speed_label)
	_car_label = UiTheme.label("", "SmallLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_car_label.name = "CarLabel"
	sv.add_child(_car_label)
	_speedo.visible = false
	add_child(_speedo)

	# City events, top right under the menu button.
	_feed = VBoxContainer.new()
	_feed.name = "EventFeed"
	_feed.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	_feed.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	_feed.offset_top = 150
	_feed.offset_right = -28
	_feed.alignment = BoxContainer.ALIGNMENT_BEGIN
	_feed.add_theme_constant_override("separation", 8)
	_feed.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_feed)

	_picker = _build_picker()
	add_child(_picker)

	Game.event.connect(add_event)
	Game.role_refused.connect(func(why: String) -> void:
		_picker_note.text = why
		show_role_picker())


## Called every frame by the city, with the car we drive (or null).
func update(delta: float, touch: TouchControls, car: CityCar = null) -> void:
	var me: Dictionary = Net.players.get(Net.local_id, {})
	if me.is_empty():
		return
	match me.role:
		"cop":
			_role_title.text = "POLICE"
			_role_title.modulate = Color(0.55, 0.72, 1.0)
			_goal.text = "Stop bank robberies. Arrest wanted robbers (red names)."
			_loot.text = ""
		"robber":
			_role_title.text = "ROBBER"
			_role_title.modulate = Color(1.0, 0.68, 0.3)
			_goal.text = "Crack the Aurum Bank vault, grab gold and bring it to the hideout."
			_loot.text = "Gold bags %d/%d · Cash $%s" % [me.bags, Heist.MAX_BAGS, CurrencyChip.format_number(me.cash)]
		_:
			_role_title.text = "CHOOSE A SIDE"
			_role_title.modulate = Color.WHITE
			_goal.text = ""
			_loot.text = ""
	if me.jailed:
		var left := maxi(0, int(ceil((Game.jail_end_ms - Time.get_ticks_msec()) / 1000.0)))
		_wanted.text = "IN JAIL · out in %d s" % left
	elif me.wanted:
		_wanted.text = "WANTED · the police can arrest you"
	else:
		_wanted.text = ""

	_flash += delta
	_alarm.visible = Game.alarm()
	_alarm.modulate.a = 0.75 + 0.25 * sin(_flash * 8.0)

	var can := Heist.available(Net.local_id, Net.players, Game.vault, Game.cars)
	var acting := not Game.my_action.is_empty()
	var note := ""                   # shown without a key: nothing to do here
	_speedo.visible = car != null
	if car:
		_speed_label.text = "%d km/h" % car.kmh()
		_car_label.text = str(car.spec.name) + ("" if touch else "  ·  E get out  ·  Space brake")
		prompt_text = "Exit car"
	elif acting:
		var t := (Time.get_ticks_msec() - int(Game.my_action.start)) / 1000.0
		_progress.value = clampf(t / float(Game.my_action.time), 0.0, 1.0)
		prompt_text = Heist.ACTION_TEXT[Game.my_action.kind]
		_prompt_label.text = prompt_text + "..."
	elif not can.is_empty():
		prompt_text = Heist.ACTION_TEXT[can.kind]
		if can.kind == "arrest":
			prompt_text += " " + str(Net.players[can.target].name)
		_progress.value = 0.0
		_prompt_label.text = ("Hold Action: " if touch else "Hold E: ") + prompt_text
	elif Shop.at_counter(me.get("pos", Vector3.INF)) and int(me.get("car", -1)) < 0:
		prompt_text = "Shop guns"
		_prompt_label.text = ("Tap Action: " if touch else "Press E: ") + prompt_text
	else:
		prompt_text = ""
		var near := Vehicles.nearest(me, Game.cars)
		if near >= 0:
			var c: Dictionary = Game.cars[near]
			var why := Vehicles.can_enter(me, c)
			var car_name: String = Vehicles.KINDS[c.kind].name
			if why == "":
				prompt_text = "Drive " + car_name
				_prompt_label.text = ("Tap Action: " if touch else "Press E: ") + prompt_text
			else:
				note = car_name + " · " + why
				_prompt_label.text = note
	_prompt.visible = (prompt_text != "" or note != "") and car == null
	_progress.visible = acting
	if touch:
		touch.set_action(prompt_text.split(" ")[0] if prompt_text != "" else "")


func add_event(text: String, kind: String) -> void:
	var l := UiTheme.label(text, "SmallLabel", HORIZONTAL_ALIGNMENT_RIGHT)
	match kind:
		"alarm": l.modulate = Color(1.0, 0.45, 0.4)
		"arrest": l.modulate = Color(0.6, 0.78, 1.0)
		"deliver": l.modulate = UiTheme.GOLD
	_feed.add_child(l)
	while _feed.get_child_count() > 5:
		_feed.get_child(0).free()
	var tw := l.create_tween()
	tw.tween_interval(6.0)
	tw.tween_property(l, "modulate:a", 0.0, 0.8)
	tw.tween_callback(l.queue_free)


func show_role_picker() -> void:
	_picker.visible = true


func picker_open() -> bool:
	return _picker.visible


func _build_picker() -> Control:
	var shade := ColorRect.new()
	shade.name = "RolePicker"
	shade.color = Color(0, 0, 0, 0.6)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.visible = false
	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	shade.add_child(center)
	var card := PanelContainer.new()
	card.theme_type_variation = "GlassPanel"
	center.add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 22)
	card.add_child(v)
	v.add_child(UiTheme.label("CHOOSE YOUR SIDE", "TitleLabel", HORIZONTAL_ALIGNMENT_CENTER))
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 24)
	v.add_child(row)
	var sides := [
		["robber", "ROBBER", "Rob the bank, run from the police and stash the gold at the hideout.", Color(1.0, 0.68, 0.3)],
		["cop", "POLICE", "Answer the alarm, chase robbers and put them in jail.", Color(0.55, 0.72, 1.0)],
	]
	for s in sides:
		var b := Button.new()
		b.name = "Role_" + s[0]
		b.theme_type_variation = &"CardButton"
		b.custom_minimum_size = Vector2(460, 230)
		var inner := VBoxContainer.new()
		inner.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		inner.alignment = BoxContainer.ALIGNMENT_CENTER
		inner.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var t := UiTheme.label(s[1], "TitleLabel", HORIZONTAL_ALIGNMENT_CENTER)
		t.modulate = s[3]
		inner.add_child(t)
		var d := UiTheme.label(s[2], "MutedLabel", HORIZONTAL_ALIGNMENT_CENTER)
		d.add_theme_font_size_override("font_size", 22)
		d.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		d.custom_minimum_size.x = 400
		inner.add_child(d)
		b.add_child(inner)
		var role: String = s[0]
		b.pressed.connect(func() -> void:
			_picker_note.text = ""
			shade.visible = false
			Game.request_role(role))
		row.add_child(b)
	_picker_note = UiTheme.label("", "ErrorLabel", HORIZONTAL_ALIGNMENT_CENTER)
	_picker_note.name = "RoleNote"
	v.add_child(_picker_note)
	return shade
