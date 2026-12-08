class_name AimPose
extends SkeletonModifier3D
## Small touches on top of the captured animations:
## - bends the upper body up or down towards where the player aims (the
##   pistol captures hold the gun level),
## - closes the fingers round the grip,
## - leans the body into a run,
## - carries what the player holds: the pistol in the right palm and a money
##   bag on the back.
## Works in the skeleton's own space, so it fits every body size.

## Finger curl in radians for the joints 01, 02 and 03 of each finger.
const GRIP_R := {
	"index": [0.35, 0.45, 0.25],     # along the trigger guard
	"middle": [1.25, 1.35, 0.7],
	"ring": [1.3, 1.4, 0.7],
	"pinky": [1.3, 1.35, 0.7],
	"thumb": [0.25, 0.35, 0.2],
}
const GRIP_L := {
	"index": [1.0, 1.1, 0.6],        # wrapped over the right hand
	"middle": [1.1, 1.2, 0.6],
	"ring": [1.15, 1.2, 0.6],
	"pinky": [1.15, 1.2, 0.6],
	"thumb": [0.2, 0.25, 0.15],
}
const FINGERS := ["index", "middle", "ring", "pinky", "thumb"]

var body: Node3D                  ## the HumanModel (its forward is +Z)
var aim_dir := Vector3.FORWARD    ## world direction the player aims
var pitch: float = 0.0            ## upward bend of the upper body, radians
var level := true                 ## wrists bend so the barrel follows aim_dir (not while running)
var amount: float = 0.0           ## 0 hands free .. 1 holding the gun
var lean: float = 0.0             ## forward lean of the body, radians
var gun: Node3D                   ## placed in the right palm each frame (top level)
var back_item: Node3D             ## placed on the back each frame (top level)

var _b := {}                      ## bone key -> index


func setup_bones(sk: Skeleton3D, keys: Dictionary) -> void:
	_b.clear()
	for k in ["spine_01", "spine_02", "spine_03", "lowerarm_r", "hand_r", "lowerarm_l", "hand_l"]:
		_b[k] = sk.find_bone(keys[k]) if keys.has(k) else -1
	for side in ["r", "l"]:
		for f in FINGERS:
			for j in 4:
				var k := "%s_%s_%s" % [f, "end" if j == 3 else "0%d" % (j + 1), side]
				_b[k] = sk.find_bone(keys[k]) if keys.has(k) else -1


func _process_modification_with_delta(_delta: float) -> void:
	var sk := get_skeleton()
	if sk == null or body == null or _b.is_empty() or _b.hand_r < 0:
		return
	var to_skel := sk.global_transform.affine_inverse()
	var up := (to_skel.basis * body.global_basis.y).normalized()
	var fwd := (to_skel.basis * body.global_basis.z).normalized()
	var side := up.cross(fwd).normalized()       # body's left

	if absf(lean) > 0.001 and _b.spine_01 >= 0:
		_turn(sk, _b.spine_01, Quaternion(side, lean), 1.0)
	if amount > 0.01:
		# Aim up or down by bending the whole upper body: the arms follow.
		if absf(pitch) > 0.001:
			for k in ["spine_01", "spine_02", "spine_03"]:
				if _b[k] >= 0:
					_turn(sk, _b[k], Quaternion(side, -pitch / 3.0), amount)
		_thumb_up(sk, "r", up)
		_thumb_up(sk, "l", up)
		if level:
			_bend_wrists(sk, (to_skel.basis * aim_dir).normalized())
		_grip(sk, "r", GRIP_R)
		_grip(sk, "l", GRIP_L)

	var to_world := sk.global_transform
	if gun and gun.visible:
		gun.global_transform = to_world * _palm(sk)
	if back_item and back_item.visible and _b.spine_03 >= 0:
		var chest := to_world * _gp(sk, _b.spine_03).origin
		var b := body.global_basis.orthonormalized()
		back_item.global_transform = Transform3D(b, chest - b.z * 0.2 - b.y * 0.12)


## Bend both wrists (by the same turn, so the hands stay together) until
## the barrel lines up with the aim; at most about 60 degrees.
func _bend_wrists(sk: Skeleton3D, aim: Vector3) -> void:
	var barrel := -_palm(sk).basis.z.normalized()
	var angle := barrel.angle_to(aim)
	if angle < 0.01:
		return
	var axis := barrel.cross(aim).normalized()
	var q := Quaternion(axis, minf(angle, 1.05))
	for s in ["r", "l"]:
		var hand: int = _b["hand_" + s]
		if hand >= 0:
			_turn(sk, hand, q, amount)


## Where the pistol sits in the right hand, in skeleton space: grip in the
## palm, barrel along the forearm (tilted up as a real wrist holds it), top
## of the slide on the thumb side.
func _palm(sk: Skeleton3D) -> Transform3D:
	var hand := _gp(sk, _b.hand_r)
	var wrist := hand.origin
	var elbow := _gp(sk, _b.lowerarm_r).origin
	var knuckle_i := _pos(sk, "index_01_r", wrist)
	var knuckle_p := _pos(sk, "pinky_01_r", wrist)
	var forearm := ((knuckle_i + knuckle_p) * 0.5 - wrist).normalized()
	if forearm.length() < 0.5:
		forearm = (wrist - elbow).normalized()
	var thumb_side := (knuckle_i - knuckle_p)
	thumb_side = (thumb_side - forearm * thumb_side.dot(forearm)).normalized()
	if thumb_side.length() < 0.5:
		thumb_side = hand.basis.y.normalized()
	# Barrel: the line of the hand raised towards the thumb side (grip angle).
	var barrel := (forearm + thumb_side * 0.3).normalized()
	var top := (thumb_side - barrel * thumb_side.dot(barrel)).normalized()
	var palm_centre := (wrist + (knuckle_i + knuckle_p) * 0.5) * 0.5
	var palm_out := barrel.cross(top).normalized()   # into the palm (sign fixed below)
	var to_palm := palm_centre - wrist
	if palm_out.dot(_pos(sk, "thumb_02_r", wrist) - palm_centre) < 0.0:
		palm_out = -palm_out
	var size := to_palm.length()
	var origin := palm_centre + palm_out * size * 0.3 - top * size * 0.15
	# Pistol model: barrel along -Z, up along +Y, grip at its origin.
	var basis := Basis(top.cross(-barrel).normalized(), top, -barrel)
	return Transform3D(basis.scaled(Vector3.ONE * _scale(sk)), origin)


## Turn the forearm about its own line so the thumb side of the hand faces
## up, as both hands do round a pistol grip.
func _thumb_up(sk: Skeleton3D, s: String, up: Vector3) -> void:
	var lower: int = _b["lowerarm_" + s]
	var hand: int = _b["hand_" + s]
	if lower < 0 or hand < 0:
		return
	var wrist := _gp(sk, hand).origin
	var f := (wrist - _gp(sk, lower).origin).normalized()
	var across := _pos(sk, "index_01_" + s, wrist) - _pos(sk, "pinky_01_" + s, wrist)
	across -= f * across.dot(f)
	var want := up - f * up.dot(f)
	if across.length() < 0.0001 or want.length() < 0.0001:
		return
	_turn(sk, lower, Quaternion(across.normalized(), want.normalized()), amount)


## Bend the fingers of one hand round the grip.
func _grip(sk: Skeleton3D, s: String, curl: Dictionary) -> void:
	var hand: int = _b["hand_" + s]
	if hand < 0:
		return
	var wrist := _gp(sk, hand).origin
	var ki := _pos(sk, "index_01_" + s, wrist)
	var kp := _pos(sk, "pinky_01_" + s, wrist)
	var across := ki - kp
	if across.length() < 0.0001:
		return
	var along := ((ki + kp) * 0.5 - wrist).normalized()
	var palm := along.cross(across).normalized()
	# The palm faces the side the thumb tip leans to.
	if palm.dot(_pos(sk, "thumb_03_" + s, wrist) - (ki + kp) * 0.5) < 0.0:
		palm = -palm
	var axis := along.cross(palm).normalized()   # turning about it moves fingers into the palm
	for f in FINGERS:
		var angles: Array = curl[f]
		for j in 3:
			var bone: int = _b.get("%s_0%d_%s" % [f, j + 1, s], -1)
			if bone < 0:
				continue
			_turn(sk, bone, Quaternion(axis, float(angles[j])), amount)


func _pos(sk: Skeleton3D, key: String, fallback: Vector3) -> Vector3:
	var bone: int = _b.get(key, -1)
	return _gp(sk, bone).origin if bone >= 0 else fallback


## Skeleton units per metre for the gun (the scans are in centimetres).
func _scale(sk: Skeleton3D) -> float:
	var s := sk.global_transform.basis.get_scale().x
	return 1.0 / s if s > 0.0 else 1.0


## Apply a rotation given in skeleton space to a bone's pose.
func _turn(sk: Skeleton3D, bone: int, q: Quaternion, weight: float) -> void:
	var g := _gp(sk, bone)
	var rot := Quaternion.IDENTITY.slerp(q, weight) * g.basis.orthonormalized().get_rotation_quaternion()
	var parent := sk.get_bone_parent(bone)
	var parent_rot := _gp(sk, parent).basis.orthonormalized().get_rotation_quaternion() \
			if parent >= 0 else Quaternion.IDENTITY
	sk.set_bone_pose_rotation(bone, (parent_rot.inverse() * rot).normalized())


## A bone's pose in skeleton space, worked out from the local poses we just
## set (the skeleton's own cache only catches up after this modifier).
static func _gp(sk: Skeleton3D, bone: int) -> Transform3D:
	var t := sk.get_bone_pose(bone)
	var p := sk.get_bone_parent(bone)
	while p >= 0:
		t = sk.get_bone_pose(p) * t
		p = sk.get_bone_parent(p)
	return t
