class_name HumanModel
extends Node3D
## A realistic person built from an appearance dictionary
## ({"gender", "base", "height"}), playing shared animations.
##
## The Renderpeople models all use the same 89-bone skeleton, but each file
## prefixes its bone names differently. Animations are copied from their
## source file and re-pointed at this model's bones by name.

signal built

const CM_TO_M := 0.01
const HIP_WINDOW := 1.6           ## seconds: hip movement slower than this is taken out
## Captures baked onto our skeleton by tools/bake_animations.gd (keyed by
## bone key rather than bone name): holding a pistol, running, falling down.
const BAKED := ["pistol_idle", "pistol_walk", "pistol_run", "pistol_back",
		"pistol_left", "pistol_right", "run", "down"]
const BAKED_DIR := "res://assets/animations/"
## Athletic build: how much thicker (across the bone) each part is made,
## and the line it thickens around. Women get part of it.
const MUSCLE := {
	"hip": [1.03, "hip", "spine_01"],
	"spine_01": [1.05, "spine_01", "neck"],
	"spine_02": [1.09, "spine_01", "neck"],
	"spine_03": [1.13, "spine_01", "neck"],
	"neck": [1.15, "neck", "head"],
	"shoulder": [1.16, "shoulder", "upperarm"],
	"upperarm": [1.24, "upperarm", "lowerarm"],
	"upperarm_twist": [1.24, "upperarm", "lowerarm"],
	"lowerarm": [1.15, "lowerarm", "hand"],
	"lowerarm_twist": [1.15, "lowerarm", "hand"],
	"upperleg": [1.08, "upperleg", "lowerleg"],
	"upperleg_twist": [1.08, "upperleg", "lowerleg"],
	"lowerleg": [1.07, "lowerleg", "foot"],
	"lowerleg_twist": [1.07, "lowerleg", "foot"],
}
const MUSCLE_FEMALE := 0.4

var look: Dictionary = {}
var skeleton: Skeleton3D
var player: AnimationPlayer

var _model: Node3D
var _current_anim: String = ""

## base id -> AnimationLibrary already re-pointed at that model's skeleton.
static var _library_cache := {}


func apply_look(new_look: Dictionary) -> void:
	var clean := Characters.sanitize(new_look)
	var same_base: bool = not look.is_empty() and look.base == clean.base
	look = clean
	var h: float = look.height
	scale = Vector3.ONE * h
	if same_base and _model != null:
		return
	_build()


func play(anim: String, blend: float = 0.3) -> void:
	_current_anim = anim
	if player and player.has_animation("aurum/" + anim):
		player.play("aurum/" + anim, blend)


## Playback speed of the current animation (a faster walk makes a run).
func set_speed(speed: float) -> void:
	if player:
		player.speed_scale = speed


func current_animation() -> String:
	return _current_anim


## Height of this person at height 1.0, in cm, measured from the scan.
func body_height_cm() -> float:
	var top := 0.0
	if _model:
		for mi in _model.find_children("*", "MeshInstance3D", true, false):
			top = maxf(top, (mi as MeshInstance3D).get_aabb().end.y)
	return top if top > 0.0 else 175.0


func _build() -> void:
	# Remove right away (not just queue) so the new nodes get the same fixed
	# names: cached animation track paths depend on them.
	for old in [_model, player]:
		if old:
			remove_child(old)
			old.queue_free()
	_model = null
	player = null

	var scene: PackedScene = load(Characters.path(look.base))
	var inst := scene.instantiate() as Node3D
	inst.name = "Body"  # fixed name: cached animation paths go through it
	# Drop the file's own animation player; ours drives every model the same way.
	for ap in inst.find_children("*", "AnimationPlayer", true, false):
		ap.get_parent().remove_child(ap)
		ap.free()
	_model = Node3D.new()
	_model.name = "Model"
	_model.scale = Vector3.ONE * CM_TO_M
	_model.add_child(inst)
	add_child(_model)
	skeleton = inst.find_children("*", "Skeleton3D", true, false)[0] as Skeleton3D
	for mi in inst.find_children("*", "MeshInstance3D", true, false):
		_build_muscle(mi as MeshInstance3D, skeleton, 1.0 if look.gender == "male" else MUSCLE_FEMALE)

	player = AnimationPlayer.new()
	player.name = "AnimationPlayer"
	add_child(player)
	player.add_animation_library("aurum", _library_for(look.base))
	play(_current_anim if _current_anim != "" else "idle", 0.0)
	built.emit()


func _library_for(base_id: String) -> AnimationLibrary:
	if _library_cache.has(base_id):
		return _library_cache[base_id]
	var lib := AnimationLibrary.new()
	var skel_path := String(get_path_to(skeleton))
	var target_bones := _bone_keys(skeleton)
	var target_hip_y := _hip_rest_height(skeleton)
	for anim_name in Characters.ANIMATIONS:
		var src_id: String = Characters.ANIMATIONS[anim_name]
		var anim := _retarget(src_id, skel_path, target_bones, target_hip_y, anim_name == "walk")
		if anim:
			lib.add_animation(anim_name, anim)
	for anim_name in BAKED:
		var anim := _baked(anim_name, skel_path, target_bones, target_hip_y)
		if anim:
			lib.add_animation(anim_name, anim)
	_library_cache[base_id] = lib
	return lib


## Copies the source file's animation and re-points each track at our bones.
func _retarget(src_id: String, skel_path: String, target_bones: Dictionary,
		target_hip_y: float, in_place: bool) -> Animation:
	var scene: PackedScene = load(Characters.path(src_id))
	var inst := scene.instantiate()
	var src_player := inst.find_children("*", "AnimationPlayer", true, false)[0] as AnimationPlayer
	var src_skel := inst.find_children("*", "Skeleton3D", true, false)[0] as Skeleton3D
	var src_keys := _bone_keys(src_skel)
	var src_hip_y := _hip_rest_height(src_skel)
	var anim: Animation = src_player.get_animation(src_player.get_animation_list()[0]).duplicate(true)
	inst.free()

	var src_name_to_key := {}
	for key in src_keys:
		src_name_to_key[src_keys[key]] = key
	var ratio := target_hip_y / src_hip_y if src_hip_y > 0.0 else 1.0

	for t in range(anim.get_track_count() - 1, -1, -1):
		var bone := String(anim.track_get_path(t).get_concatenated_subnames())
		var key: String = src_name_to_key.get(bone, "")
		var type := anim.track_get_type(t)
		var keep := key != "" and target_bones.has(key)
		if keep and type == Animation.TYPE_POSITION_3D and key != "hip":
			keep = false  # bone lengths come from the target body, not the source
		if keep and type == Animation.TYPE_SCALE_3D:
			keep = false
		if not keep:
			anim.remove_track(t)
			continue
		anim.track_set_path(t, NodePath(skel_path + ":" + str(target_bones[key])))
		if type == Animation.TYPE_POSITION_3D:
			_fit_hip_track(anim, t, ratio, in_place)
	anim.loop_mode = Animation.LOOP_LINEAR
	return anim


## Thickens arms, shoulders, chest and neck by widening each bone's part of
## the mesh across the bone (never along it, so the joints stay put). Done
## once on the shared skin of each body.
static func _build_muscle(mi: MeshInstance3D, sk: Skeleton3D, strength: float) -> void:
	var skin := mi.skin
	if skin == null or skin.has_meta("aurum_muscle"):
		return
	skin.set_meta("aurum_muscle", true)
	var keys := _bone_keys(sk)
	var key_of := {}
	for k in keys:
		key_of[keys[k]] = k
	for i in skin.get_bind_count():
		var bone_name := String(skin.get_bind_name(i))
		var bone := sk.find_bone(bone_name) if bone_name != "" else skin.get_bind_bone(i)
		if bone < 0:
			continue
		var key: String = key_of.get(sk.get_bone_name(bone), "")
		var side := ""
		if key.ends_with("_l") or key.ends_with("_r"):
			side = key.right(2)
			key = key.left(key.length() - 2)
		if not MUSCLE.has(key):
			continue
		var spec: Array = MUSCLE[key]
		var from := sk.find_bone(keys.get(str(spec[1]) + side, ""))
		var to := sk.find_bone(keys.get(str(spec[2]) + side, ""))
		if from < 0 or to < 0:
			continue
		var line := sk.get_bone_global_rest(to).origin - sk.get_bone_global_rest(from).origin
		var rest := sk.get_bone_global_rest(bone)
		var a := (rest.basis.inverse() * line).normalized()
		if a.length() < 0.5:
			continue
		var k := 1.0 + (float(spec[0]) - 1.0) * strength
		# Scale by k across the axis a: S = I + (k - 1)(I - a aT).
		var cols: Array[Vector3] = []
		for e in [Vector3.RIGHT, Vector3.UP, Vector3.BACK]:
			cols.append(e * k - a * (a.dot(e)) * (k - 1.0))
		var widen := Transform3D(Basis(cols[0], cols[1], cols[2]), Vector3.ZERO)
		skin.set_bind_pose(i, widen * skin.get_bind_pose(i))


## A baked capture with its tracks pointed at this model's bones.
static func _baked(anim_name: String, skel_path: String, target_bones: Dictionary,
		target_hip_y: float) -> Animation:
	var src: Animation = load(BAKED_DIR + anim_name + ".res")
	if src == null:
		return null
	var anim: Animation = src.duplicate(true)
	var ratio := 1.0
	if anim.has_meta("hip_height") and float(anim.get_meta("hip_height")) > 0.0:
		ratio = target_hip_y / float(anim.get_meta("hip_height"))
	for t in range(anim.get_track_count() - 1, -1, -1):
		var key := String(anim.track_get_path(t).get_concatenated_subnames())
		if not target_bones.has(key):
			anim.remove_track(t)
			continue
		anim.track_set_path(t, NodePath(skel_path + ":" + str(target_bones[key])))
		if anim.track_get_type(t) == Animation.TYPE_POSITION_3D and not is_equal_approx(ratio, 1.0):
			for k in anim.track_get_key_count(t):
				anim.track_set_key_value(t, k, (anim.track_get_key_value(t, k) as Vector3) * ratio)
	return anim


## Scales hip movement to the target's size and keeps the body over the
## player's feet (the captures stand a little off their own origin); for
## walking, also removes the forward travel.
static func _fit_hip_track(anim: Animation, t: int, ratio: float, in_place: bool) -> void:
	var n := anim.track_get_key_count(t)
	if n == 0:
		return
	var first: Vector3 = anim.track_get_key_value(t, 0)
	var last: Vector3 = anim.track_get_key_value(t, n - 1)
	var length := maxf(anim.length, 0.001)
	var values: Array[Vector3] = []
	var times: Array[float] = []
	for k in n:
		var v: Vector3 = anim.track_get_key_value(t, k)
		times.append(anim.track_get_key_time(t, k))
		if in_place:
			var drift := (last - first) * (times[k] / length)
			v.x -= drift.x
			v.z -= drift.z
		values.append(v)
	# Take out slow wandering (the average over HIP_WINDOW seconds) and keep
	# the sway, so the body stays over the feet.
	var sums: Array[Vector3] = [Vector3.ZERO]
	for k in n:
		sums.append(sums[k] + values[k])
	var lo := 0
	var hi := 0
	for k in n:
		while times[lo] < times[k] - HIP_WINDOW * 0.5:
			lo += 1
		while hi < n and times[hi] <= times[k] + HIP_WINDOW * 0.5:
			hi += 1
		var avg := (sums[hi] - sums[lo]) / float(hi - lo)
		var v := values[k] - Vector3(avg.x, 0, avg.z)
		anim.track_set_key_value(t, k, v * ratio)


## Maps a model-neutral bone key ("hip", "upperarm_l") to this skeleton's bone name.
static func _bone_keys(sk: Skeleton3D) -> Dictionary:
	var names: Array[String] = []
	for i in sk.get_bone_count():
		names.append(sk.get_bone_name(i))
	var prefix := _common_prefix(names.filter(func(n: String) -> bool: return not n.begins_with("_")))
	var re := RegEx.create_from_string("_\\d+$")
	var out := {}
	for n in names:
		var key := n
		if not n.begins_with("_"):
			key = re.sub(n.substr(prefix.length()), "")
		out[key] = n
	return out


static func _common_prefix(names: Array) -> String:
	if names.is_empty():
		return ""
	var p: String = names[0]
	for n in names:
		while not str(n).begins_with(p):
			p = p.left(p.length() - 1)
	# Only cut at a word boundary, so "root_01" style names keep their stem.
	var cut := p.rfind("_")
	return p.left(cut + 1) if cut >= 0 else ""


static func _hip_rest_height(sk: Skeleton3D) -> float:
	var keys := _bone_keys(sk)
	if not keys.has("hip"):
		return 0.0
	return sk.get_bone_global_rest(sk.find_bone(keys.hip)).origin.y
