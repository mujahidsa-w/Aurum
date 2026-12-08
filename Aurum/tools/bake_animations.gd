extends Node
## Bakes motion-capture animations from other skeletons onto our people's
## skeleton and saves them in assets/animations/. Run once after putting the
## source files in tools/_anim_src/ (they are not shipped):
##
##   godot --headless --path . res://tools/bake_animations.tscn
##
## How: for every frame, each bone of ours is turned like the matching source
## bone (relative to its rest), then swung so it points exactly where the
## source bone points. That keeps poses right even though the source stands
## in a T-pose and ours in an A-pose, and the sizes differ.

const TARGET := "res://assets/characters/renderpeople/eric.glb"
const OUT := "res://assets/animations/"
const FPS := 30.0

## Source bone name (number suffix removed) -> our bone key, per source rig.
const MAP_ALLYCE := {
	"Hips": "hip", "Spine": "spine_01", "Chest": "spine_03", "Neck": "neck", "Head": "head",
	"ArmL": "upperarm_l", "ForeL": "lowerarm_l", "HandL": "hand_l",
	"ArmR": "upperarm_r", "ForeR": "lowerarm_r", "HandR": "hand_r",
	"ThighL": "upperleg_l", "ShinL": "lowerleg_l", "FootL": "foot_l",
	"ThighR": "upperleg_r", "ShinR": "lowerleg_r", "FootR": "foot_r",
}
const MAP_R15 := {
	"LowerTorso": "hip", "UpperTorso": "spine_03", "Head": "head",
	"LeftUpperArm": "upperarm_l", "LeftLowerArm": "lowerarm_l", "LeftHand": "hand_l",
	"RightUpperArm": "upperarm_r", "RightLowerArm": "lowerarm_r", "RightHand": "hand_r",
	"LeftUpperLeg": "upperleg_l", "LeftLowerLeg": "lowerleg_l", "LeftFoot": "foot_l",
	"RightUpperLeg": "upperleg_r", "RightLowerLeg": "lowerleg_r", "RightFoot": "foot_r",
}

## [source file, animation, our name, loop, travel removed]
const JOBS := [
	["allyce.glb", "pistol_idle", "pistol_idle", true, true],
	["allyce.glb", "pistol_walk", "pistol_walk", true, true],
	["allyce.glb", "pistol_run", "pistol_run", true, true],
	["allyce.glb", "pistol_walk_backward", "pistol_back", true, true],
	["allyce.glb", "pistol_strafe", "pistol_left", true, true],
	["allyce.glb", "pistol_strafe_2", "pistol_right", true, true],
	["roblox.glb", "Unarmed_Run_Forward", "run", true, true],
	["roblox.glb", "Falling_Back_Death", "down", false, false],
]

## Bones that only lend their position (to aim their parent): they keep
## our own rest turn, so wrists stay straight on the grip and the head level.
const KEEP_REST := ["hand_l", "hand_r", "head"]

## Direction bones: bone key -> the child key it points at.
const POINTS_AT := {
	"spine_01": "neck", "spine_03": "neck", "neck": "head",
	"upperarm_l": "lowerarm_l", "lowerarm_l": "hand_l",
	"upperarm_r": "lowerarm_r", "lowerarm_r": "hand_r",
	"upperleg_l": "lowerleg_l", "lowerleg_l": "foot_l",
	"upperleg_r": "lowerleg_r", "lowerleg_r": "foot_r",
}


func _ready() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var target := (load(TARGET) as PackedScene).instantiate()
	add_child(target)
	var tsk := target.find_children("*", "Skeleton3D", true, false)[0] as Skeleton3D
	var tkeys := HumanModel._bone_keys(tsk)
	for job in JOBS:
		var src := (load("res://tools/_anim_src/" + job[0]) as PackedScene).instantiate()
		add_child(src)
		var anim := _bake(src, tsk, tkeys, job)
		var err := ResourceSaver.save(anim, OUT + job[2] + ".res")
		print("baked ", job[2], " ", anim.length, "s, ", anim.get_track_count(), " tracks -> ", err)
		src.queue_free()
		await get_tree().process_frame
	get_tree().quit()


func _bake(src: Node, tsk: Skeleton3D, tkeys: Dictionary, job: Array) -> Animation:
	var ssk := src.find_children("*", "Skeleton3D", true, false)[0] as Skeleton3D
	var player := src.find_children("*", "AnimationPlayer", true, false)[0] as AnimationPlayer
	var map: Dictionary = MAP_ALLYCE if job[0] == "allyce.glb" else MAP_R15
	var re := RegEx.create_from_string("_\\d+$")
	var src_of := {}      # our key -> source bone index
	for i in ssk.get_bone_count():
		var n := re.sub(ssk.get_bone_name(i), "")
		if map.has(n):
			src_of[map[n]] = i
	var tidx := {}        # our key -> our bone index
	for k in tkeys:
		tidx[k] = tsk.find_bone(tkeys[k])

	# Facing of each rig from its rest: right = right arm - left arm.
	# Source bones are read in the file's own space: some rigs (the Roblox
	# pack) move the whole body through a node above the skeleton.
	var s_space := (src as Node3D).global_transform.affine_inverse() * ssk.global_transform
	var s_rest := _rest_globals(ssk, s_space)
	var t_rest := _rest_globals(tsk)
	var s_basis := _facing(s_rest[src_of.upperarm_r].origin - s_rest[src_of.upperarm_l].origin)
	var t_basis := _facing(t_rest[tidx.upperarm_r].origin - t_rest[tidx.upperarm_l].origin)
	var to_t := t_basis * s_basis.inverse()     # source space -> our space (rotation)
	var to_tq := to_t.get_rotation_quaternion()
	# Size from leg length (some rigs keep the hips at their origin).
	var t_leg := t_rest[tidx.upperleg_l].origin.distance_to(t_rest[tidx.lowerleg_l].origin) + t_rest[tidx.lowerleg_l].origin.distance_to(t_rest[tidx.foot_l].origin)
	var s_leg := s_rest[src_of.upperleg_l].origin.distance_to(s_rest[src_of.lowerleg_l].origin) + s_rest[src_of.lowerleg_l].origin.distance_to(s_rest[src_of.foot_l].origin)
	var size := t_leg / maxf(s_leg, 0.0001)

	var src_anim := player.get_animation(job[1])
	var length := src_anim.length
	var frames := maxi(2, int(round(length * FPS)) + 1)
	var out := Animation.new()
	out.length = length
	out.loop_mode = Animation.LOOP_LINEAR if job[3] else Animation.LOOP_NONE
	var rot_tracks := {}
	# Only the bones the capture moves: the rest (fingers, face) keep each
	# body's own pose.
	for k in src_of:
		if tidx.get(k, -1) < 0 or k in KEEP_REST:
			continue
		var t := out.add_track(Animation.TYPE_ROTATION_3D)
		out.track_set_path(t, NodePath("Skeleton3D:" + k))
		rot_tracks[k] = t
	var hip_track := out.add_track(Animation.TYPE_POSITION_3D)
	out.track_set_path(hip_track, NodePath("Skeleton3D:hip"))

	var order := _order(tsk)
	var hip_positions: Array[Vector3] = []
	var times: Array[float] = []
	player.play(job[1])
	for f in frames:
		var time := minf(length, f / FPS)
		player.seek(time, true)
		var sg := _globals(ssk, (src as Node3D).global_transform.affine_inverse() * ssk.global_transform)
		var tg := {}            # our bone index -> new global transform
		var swing := {}         # our bone index -> swing correction
		for b in order:
			var parent := tsk.get_bone_parent(b)
			var parent_g: Transform3D = tg[parent] if parent >= 0 else Transform3D()
			var rest_local := tsk.get_bone_rest(b)
			var key := _key_of(tkeys, tsk.get_bone_name(b))
			var g := parent_g * rest_local
			if key != "" and src_of.has(key) and not key in KEEP_REST:
				var s: int = src_of[key]
				var delta := sg[s].basis.get_rotation_quaternion() * s_rest[s].basis.get_rotation_quaternion().inverse()
				var q: Quaternion = to_tq * delta * to_tq.inverse() * t_rest[b].basis.get_rotation_quaternion()
				var sw := Quaternion.IDENTITY
				var child_key: String = POINTS_AT.get(key, "")
				if child_key != "" and src_of.has(child_key) and tidx.get(child_key, -1) >= 0:
					var want: Vector3 = to_t * (sg[src_of[child_key]].origin - sg[s].origin)
					var rest_dir := t_rest[b].basis.inverse() * (t_rest[tidx[child_key]].origin - t_rest[b].origin)
					var have := Basis(q) * rest_dir
					if want.length() > 0.0001 and have.length() > 0.0001:
						sw = Quaternion(have.normalized(), want.normalized())
				else:
					sw = swing.get(parent, Quaternion.IDENTITY)
				swing[b] = sw
				var rot := (sw * q).normalized()
				g = Transform3D(Basis(rot).scaled(t_rest[b].basis.get_scale()), g.origin)
				if key == "hip":
					var moved: Vector3 = to_t * (sg[s].origin - s_rest[s].origin) * size
					g.origin = t_rest[b].origin + moved
			else:
				swing[b] = swing.get(parent, Quaternion.IDENTITY)
			tg[b] = g
		for k in rot_tracks:
			var b: int = tidx[k]
			var parent := tsk.get_bone_parent(b)
			var parent_rot: Quaternion = (tg[parent] as Transform3D).basis.get_rotation_quaternion() if parent >= 0 else Quaternion.IDENTITY
			var local := (parent_rot.inverse() * (tg[b] as Transform3D).basis.get_rotation_quaternion()).normalized()
			out.rotation_track_insert_key(rot_tracks[k], time, local)
		var hip_parent := tsk.get_bone_parent(tidx.hip)
		var hp: Vector3 = (tg[tidx.hip] as Transform3D).origin
		if not job[4]:
			# Falls: keep the lowest part of the body on the ground.
			var low := INF
			for k in ["foot_l", "foot_r", "hand_l", "hand_r", "head", "hip", "spine_03"]:
				low = minf(low, (tg[tidx[k]] as Transform3D).origin.y)
			hp.y += t_rest[tidx.foot_l].origin.y - low
		if hip_parent >= 0:
			hp = (tg[hip_parent] as Transform3D).affine_inverse() * hp
		hip_positions.append(hp)
		times.append(time)
	# Running on the spot: take out the travel over the loop.
	if job[4] and hip_positions.size() > 1:
		var drift := hip_positions[-1] - hip_positions[0]
		for i in hip_positions.size():
			var d := drift * (times[i] / maxf(length, 0.0001))
			hip_positions[i] -= Vector3(d.x, 0, d.z)
	for i in hip_positions.size():
		out.position_track_insert_key(hip_track, times[i], hip_positions[i])
	out.set_meta("hip_height", t_rest[tidx.hip].origin.y)
	return out


func _facing(right: Vector3) -> Basis:
	var r := Vector3(right.x, 0, right.z).normalized()
	var up := Vector3.UP
	var fwd := up.cross(r).normalized()
	return Basis(r, up, fwd)


static func _key_of(keys: Dictionary, bone_name: String) -> String:
	for k in keys:
		if keys[k] == bone_name:
			return k
	return ""


static func _order(sk: Skeleton3D) -> Array[int]:
	var out: Array[int] = []
	var todo: Array[int] = []
	for i in sk.get_bone_count():
		if sk.get_bone_parent(i) < 0:
			todo.append(i)
	while not todo.is_empty():
		var b: int = todo.pop_front()
		out.append(b)
		for c in sk.get_bone_children(b):
			todo.append(c)
	return out


static func _rest_globals(sk: Skeleton3D, space := Transform3D()) -> Array[Transform3D]:
	var out: Array[Transform3D] = []
	for i in sk.get_bone_count():
		out.append(space * sk.get_bone_global_rest(i))
	return out


static func _globals(sk: Skeleton3D, space: Transform3D) -> Array[Transform3D]:
	var out: Array[Transform3D] = []
	for i in sk.get_bone_count():
		var t := sk.get_bone_pose(i)
		var p := sk.get_bone_parent(i)
		while p >= 0:
			t = sk.get_bone_pose(p) * t
			p = sk.get_bone_parent(p)
		out.append(space * t)
	return out
