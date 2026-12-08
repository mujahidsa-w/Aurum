class_name AimPose
extends SkeletonModifier3D
## Procedural body movement on top of the captured animations:
## - holds a pistol out in both hands towards where the player aims (or low
##   and ready while running),
## - leans the body into a run,
## - carries what the player holds: the pistol in the right hand and a money
##   bag on the back.
## Works in the skeleton's own space, so it fits every body size.

var body: Node3D                  ## the HumanModel (its forward is +Z)
var aim_dir := Vector3.FORWARD    ## world direction the gun points
var amount: float = 0.0           ## 0 arms free .. 1 fully holding the gun
var lean: float = 0.0             ## forward lean of the body, radians
var gun: Node3D                   ## placed in the hands each frame (top level)
var back_item: Node3D             ## placed on the back each frame (top level)

var _b := {}                      ## bone key -> index


func setup_bones(sk: Skeleton3D, keys: Dictionary) -> void:
	_b.clear()
	for k in ["spine_01", "spine_02", "spine_03", "upperarm_r", "lowerarm_r", "hand_r",
			"upperarm_l", "lowerarm_l", "hand_l"]:
		_b[k] = sk.find_bone(keys[k]) if keys.has(k) else -1
	# A finger bone for each hand, to keep the hands in line with the arms.
	for side in ["r", "l"]:
		_b["finger_" + side] = -1
		var hand: int = _b["hand_" + side]
		if hand < 0:
			continue
		for c in sk.get_bone_children(hand):
			if sk.get_bone_name(c).to_lower().contains("middle") or _b["finger_" + side] < 0:
				_b["finger_" + side] = c


func _process_modification_with_delta(_delta: float) -> void:
	var sk := get_skeleton()
	if sk == null or body == null or _b.is_empty() or _b.hand_l < 0 or _b.hand_r < 0:
		return
	var to_skel := sk.global_transform.affine_inverse()
	var up := (to_skel.basis * body.global_basis.y).normalized()
	var fwd := (to_skel.basis * body.global_basis.z).normalized()
	var right := fwd.cross(up).normalized()

	if absf(lean) > 0.001 and _b.spine_01 >= 0:
		_turn(sk, _b.spine_01, Quaternion(up.cross(fwd).normalized(), lean), 1.0)

	if amount > 0.01:
		var d := (to_skel.basis * aim_dir).normalized()
		var shoulder_r := _gp(sk, _b.upperarm_r).origin
		var shoulder_l := _gp(sk, _b.upperarm_l).origin
		var reach := _len(sk, _b.upperarm_r, _b.lowerarm_r) + _len(sk, _b.lowerarm_r, _b.hand_r)
		# Both arms out straight in front of the chest, meeting at the gun.
		var centre := shoulder_r.lerp(shoulder_l, 0.4)
		var grip := centre + d * reach * 0.88 + up * reach * 0.05
		_reach(sk, _b.upperarm_r, _b.lowerarm_r, _b.hand_r, grip, -up + right * 0.6)
		_reach(sk, _b.upperarm_l, _b.lowerarm_l, _b.hand_l, grip - right * reach * 0.07 - up * reach * 0.06,
				-up - right * 0.6)
		for side in ["r", "l"]:
			var hand: int = _b["hand_" + side]
			if _b["finger_" + side] >= 0:
				var forearm := _gp(sk, hand).origin - _gp(sk, _b["lowerarm_" + side]).origin
				_point(sk, hand, _b["finger_" + side], forearm + right * (0.3 if side == "l" else -0.3) * forearm.length())

	var to_world := sk.global_transform
	if gun and gun.visible:
		var hand := to_world * _gp(sk, _b.hand_r).origin
		var dir := aim_dir.normalized()
		var w_up := body.global_basis.y.normalized()
		if absf(dir.dot(w_up)) > 0.98:
			w_up = body.global_basis.z.normalized()
		gun.global_transform = Transform3D(Basis.looking_at(dir, w_up), hand + dir * 0.06 + w_up * 0.02)
	if back_item and back_item.visible and _b.spine_03 >= 0:
		var chest := to_world * _gp(sk, _b.spine_03).origin
		var b := body.global_basis.orthonormalized()
		back_item.global_transform = Transform3D(b, chest - b.z * 0.2 - b.y * 0.12)


## Bend an arm so the hand reaches `target` (two bones, elbow towards `pole`).
func _reach(sk: Skeleton3D, upper: int, lower: int, hand: int, target: Vector3, pole: Vector3) -> void:
	if upper < 0 or lower < 0:
		return
	var s := _gp(sk, upper).origin
	var a := _len(sk, upper, lower)
	var b := _len(sk, lower, hand)
	var to_target := target - s
	var dist := clampf(to_target.length(), absf(a - b) + 0.01, a + b - 0.01)
	var u := to_target.normalized()
	var cos_a := clampf((a * a + dist * dist - b * b) / (2.0 * a * dist), -1.0, 1.0)
	var p := (pole - u * pole.dot(u)).normalized()
	var elbow := s + u * a * cos_a + p * a * sqrt(1.0 - cos_a * cos_a)
	var hand_at := s + u * dist
	_point(sk, upper, lower, elbow - s)
	_point(sk, lower, hand, hand_at - elbow)


## Turn `bone` so its child lies along `want` (blended by `amount`).
func _point(sk: Skeleton3D, bone: int, child: int, want: Vector3) -> void:
	var from := _gp(sk, child).origin - _gp(sk, bone).origin
	if from.length() < 0.0001 or want.length() < 0.0001:
		return
	_turn(sk, bone, Quaternion(from.normalized(), want.normalized()), amount)


## Apply a rotation given in skeleton space to a bone's pose.
func _turn(sk: Skeleton3D, bone: int, q: Quaternion, weight: float) -> void:
	var g := _gp(sk, bone)
	var rot := Quaternion.IDENTITY.slerp(q, weight) * g.basis.orthonormalized().get_rotation_quaternion()
	var parent := sk.get_bone_parent(bone)
	var parent_rot := _gp(sk, parent).basis.orthonormalized().get_rotation_quaternion() \
			if parent >= 0 else Quaternion.IDENTITY
	sk.set_bone_pose_rotation(bone, (parent_rot.inverse() * rot).normalized())


static func _len(sk: Skeleton3D, bone: int, child: int) -> float:
	if bone < 0 or child < 0:
		return 0.0
	return _gp(sk, bone).origin.distance_to(_gp(sk, child).origin)


## A bone's pose in skeleton space, worked out from the local poses we just
## set (the skeleton's own cache only catches up after this modifier).
static func _gp(sk: Skeleton3D, bone: int) -> Transform3D:
	var t := sk.get_bone_pose(bone)
	var p := sk.get_bone_parent(bone)
	while p >= 0:
		t = sk.get_bone_pose(p) * t
		p = sk.get_bone_parent(p)
	return t
