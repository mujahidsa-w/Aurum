class_name AimPose
extends SkeletonModifier3D
## Holds a gun the way people really do, on top of the captured animations:
## 1. the gun is placed first: a pistol where the captured right hand holds
##    it, a rifle with its butt in the right shoulder; the barrel follows
##    the aim (or points low and ready while running),
## 2. both arms are bent (two-bone IK) so each hand lands on its place on
##    the gun (Props.SOCKETS): the right palm round the grip, the left palm
##    on the grip's other side (pistol) or under the handguard (rifle),
## 3. the fingers close round what they hold.
## Also: the upper body bends up or down with the aim, a rifle is held with
## the left shoulder forward, the body leans into a run, and a money bag
## rides on the back. Works in the skeleton's own space, for every body.

## Finger curl in radians for the joints 01, 02 and 03 of each finger.
const GRIP_R := {
	"index": [0.55, 0.7, 0.35],      # on the trigger
	"middle": [1.35, 1.45, 0.75],
	"ring": [1.4, 1.5, 0.75],
	"pinky": [1.4, 1.45, 0.75],
	"thumb": [0.3, 0.4, 0.25],
}
const GRIP_L_PISTOL := {
	"index": [1.15, 1.2, 0.6],       # wrapped over the right hand's fingers
	"middle": [1.2, 1.25, 0.6],
	"ring": [1.25, 1.25, 0.6],
	"pinky": [1.25, 1.25, 0.6],
	"thumb": [0.15, 0.2, 0.1],
}
const GRIP_L_RIFLE := {
	"index": [0.9, 1.0, 0.5],        # round the handguard from below
	"middle": [1.0, 1.05, 0.5],
	"ring": [1.05, 1.1, 0.5],
	"pinky": [1.05, 1.1, 0.5],
	"thumb": [0.5, 0.4, 0.2],
}
const FINGERS := ["index", "middle", "ring", "pinky", "thumb"]
const GRIP_WIDTH := 0.03          ## m: the palm sits this far from the middle of a grip
const SHOULDER_POCKET := Vector3(-0.07, -0.04, 0.07)  ## m from the right shoulder: (left, up, forward)
const RIFLE_BLADE := 0.4          ## rad: left shoulder forward with a rifle
const AIM_YAW_MAX := 0.5          ## radians the gun may point off the chest's forward
const HEAD_UP := 0.3              ## rad: chin up from the captured stance, to look along the gun

var body: Node3D                  ## the HumanModel (its forward is +Z)
var kind := "pistol"              ## which gun is held: a key of Props.SOCKETS
var aim_dir := Vector3.BACK       ## world direction the player aims
var pitch: float = 0.0            ## upward bend of the upper body, radians
var level := true                 ## aiming (false: low and ready, as while running)
var amount: float = 0.0           ## 0 hands free .. 1 holding the gun
var lean: float = 0.0             ## forward lean of the body, radians
var gun: Node3D                   ## placed each frame (top level)
var back_item: Node3D             ## placed on the back each frame (top level)

var _b := {}                      ## bone key -> index
var _hand := {}                   ## "r"/"l" -> [hand frame in bone space (Basis), palm centre offset (Vector3)]


func setup_bones(sk: Skeleton3D, keys: Dictionary) -> void:
	_b.clear()
	_hand.clear()
	for k in ["spine_01", "spine_02", "spine_03", "neck", "head", "upperarm_r", "lowerarm_r", "hand_r",
			"upperarm_l", "lowerarm_l", "hand_l"]:
		_b[k] = sk.find_bone(keys[k]) if keys.has(k) else -1
	for side in ["r", "l"]:
		for f in FINGERS:
			for j in 4:
				var k := "%s_%s_%s" % [f, "end" if j == 3 else "0%d" % (j + 1), side]
				_b[k] = sk.find_bone(keys[k]) if keys.has(k) else -1
	# Each hand's own frame (across the knuckles, along the hand, out of the
	# palm), measured once on the body at rest.
	for s in ["r", "l"]:
		var hand: int = _b["hand_" + s]
		if hand < 0 or _b["index_01_" + s] < 0 or _b["pinky_01_" + s] < 0:
			continue
		var rest := sk.get_bone_global_rest(hand)
		var w := rest.origin
		var ki := sk.get_bone_global_rest(_b["index_01_" + s]).origin
		var kp := sk.get_bone_global_rest(_b["pinky_01_" + s]).origin
		var frame := _frame(w, ki, kp, _rest_pos(sk, "thumb_03_" + s, ki))
		var rot := rest.basis.orthonormalized()
		var centre := (w + (ki + kp) * 0.5) * 0.5
		_hand[s] = [rot.inverse() * frame, rot.inverse() * (centre - w)]


func _process_modification_with_delta(_delta: float) -> void:
	var sk := get_skeleton()
	if sk == null or body == null or _b.is_empty() or _b.hand_r < 0:
		return
	var to_skel := sk.global_transform.affine_inverse()
	var up := (to_skel.basis * body.global_basis.y).normalized()
	var fwd := (to_skel.basis * body.global_basis.z).normalized()
	var side := up.cross(fwd).normalized()       # body's left
	var u := _scale(sk)                          # skeleton units per metre

	if absf(lean) > 0.001 and _b.spine_01 >= 0:
		_turn(sk, _b.spine_01, Quaternion(side, lean), 1.0)
	var holding := amount > 0.01 and _hand.size() == 2
	if holding:
		var rifle := kind == "ak"
		for k in ["spine_01", "spine_02", "spine_03"]:
			if _b[k] < 0:
				continue
			# Aim up or down by bending the whole upper body.
			if absf(pitch) > 0.001:
				_turn(sk, _b[k], Quaternion(side, -pitch / 3.0), amount)
			if rifle:
				_turn(sk, _b[k], Quaternion(up, -RIFLE_BLADE / 3.0), amount)
		if rifle and _b.neck >= 0:
			_turn(sk, _b.neck, Quaternion(up, RIFLE_BLADE), amount)
		if level and _b.head >= 0:
			_turn(sk, _b.head, Quaternion(side, -HEAD_UP), amount)  # eyes along the sights

	var g := _gun_place(sk, up, fwd, side, u, (to_skel.basis * aim_dir).normalized())
	if holding:
		var sockets: Dictionary = Props.SOCKETS.get(kind, Props.SOCKETS.pistol)
		# Right hand round the grip: palm against the grip's right side.
		var r_palm := (g.basis * Vector3.LEFT).normalized()
		var r_across := (g.basis * (sockets.grip_up as Vector3)).normalized()
		var r_centre := g * (sockets.grip as Vector3) - r_palm * GRIP_WIDTH * u
		_hold(sk, "r", r_centre, r_across, r_palm, up)
		# Left hand on its support place.
		var l_palm := (g.basis * (sockets.support_up as Vector3)).normalized()
		var l_across := (g.basis * (Vector3.FORWARD if kind == "ak" else sockets.grip_up as Vector3)).normalized()
		_hold(sk, "l", g * (sockets.support as Vector3), l_across, l_palm, up)
		_grip(sk, "r", GRIP_R)
		_grip(sk, "l", GRIP_L_RIFLE if kind == "ak" else GRIP_L_PISTOL)

	var to_world := sk.global_transform
	if gun and gun.visible:
		gun.global_transform = to_world * g
	if back_item and back_item.visible and _b.spine_03 >= 0:
		var chest := to_world * _gp(sk, _b.spine_03).origin
		var b := body.global_basis.orthonormalized()
		back_item.global_transform = Transform3D(b, chest - b.z * 0.2 - b.y * 0.12)


## Where the gun is, in skeleton space (its basis carries the skeleton's
## units, so in the world it comes out at its real size).
func _gun_place(sk: Skeleton3D, up: Vector3, fwd: Vector3, side: Vector3, u: float, aim: Vector3) -> Transform3D:
	# Arms can only hold a gun so far round to the side; past that the body
	# turns (the player script faces the camera), so keep the aim in front.
	var flat := aim - up * aim.dot(up)
	if level and flat.length() > 0.01:
		var yaw := fwd.signed_angle_to(flat.normalized(), up)
		var keep := clampf(yaw, -AIM_YAW_MAX, AIM_YAW_MAX)
		if keep != yaw:
			aim = aim.rotated(up, keep - yaw).normalized()
	var barrel := aim if level else (fwd - up * (0.45 if kind == "ak" else 0.75) + side * (0.3 if kind == "ak" else 0.0)).normalized()
	if absf(barrel.dot(up)) > 0.97:
		barrel = fwd
	var top := (up - barrel * up.dot(barrel)).normalized()
	var basis := Basis(top.cross(-barrel).normalized(), top, -barrel)
	if kind == "ak" and _b.upperarm_r >= 0:
		# Butt in the shoulder pocket, just inside the right shoulder.
		var shoulder := _gp(sk, _b.upperarm_r).origin
		var drop := 0.0 if level else 0.1
		var pocket := shoulder + (side * SHOULDER_POCKET.x + up * (SHOULDER_POCKET.y - drop) + fwd * SHOULDER_POCKET.z) * u
		var butt: Vector3 = Props.SOCKETS.ak.butt
		return Transform3D(basis.scaled(Vector3.ONE * u), pocket - basis * butt * u)
	# Pistol: where the captured right hand has it, in the middle of the palm.
	var hand := _gp(sk, _b.hand_r).origin
	var centre := hand
	if _hand.has("r"):
		centre = _gp(sk, _b.hand_r) * (_hand.r[1] as Vector3)
	var grip := centre + (basis * Vector3.LEFT) * GRIP_WIDTH * u
	return Transform3D(basis.scaled(Vector3.ONE * u), grip)


## Bend one arm so its palm centre lands on `centre`, the hand turned so its
## knuckles run along `across` and its palm faces `palm`.
func _hold(sk: Skeleton3D, s: String, centre: Vector3, across: Vector3, palm: Vector3, up: Vector3) -> void:
	var upper: int = _b["upperarm_" + s]
	var lower: int = _b["lowerarm_" + s]
	var hand: int = _b["hand_" + s]
	if upper < 0 or lower < 0 or hand < 0:
		return
	var local_frame: Basis = _hand[s][0]
	# The wanted frame, with the same handedness as the measured one.
	var a := (across - palm * across.dot(palm)).normalized()
	var along := palm.cross(a)
	if Basis(a, along, palm).determinant() * local_frame.determinant() < 0.0:
		along = -along
	var want := Basis(a, along, palm)
	var rot := (want * local_frame.inverse()).orthonormalized()
	var wrist := centre - rot * (_hand[s][1] as Vector3)
	# Elbow: where the capture had it, kept a little down and out.
	var sh := _gp(sk, upper).origin
	var elbow_now := _gp(sk, lower).origin
	var out := (elbow_now - sh) - up * (elbow_now - sh).length() * 0.3
	_reach(sk, upper, lower, hand, wrist, out)
	var g := _gp(sk, hand)
	var have := g.basis.orthonormalized().get_rotation_quaternion()
	_turn(sk, hand, rot.get_rotation_quaternion() * have.inverse(), amount)


## Bend an arm so the wrist reaches `target` (elbow towards `pole`).
func _reach(sk: Skeleton3D, upper: int, lower: int, hand: int, target: Vector3, pole: Vector3) -> void:
	var s := _gp(sk, upper).origin
	var a := _len(sk, upper, lower)
	var b := _len(sk, lower, hand)
	var to_target := target - s
	var dist := clampf(to_target.length(), absf(a - b) + 0.01 * a, (a + b) * 0.999)
	var u := to_target.normalized()
	var cos_a := clampf((a * a + dist * dist - b * b) / (2.0 * a * dist), -1.0, 1.0)
	var p := pole - u * pole.dot(u)
	if p.length() < 0.0001:
		return
	p = p.normalized()
	var elbow := s + u * a * cos_a + p * a * sqrt(1.0 - cos_a * cos_a)
	_point(sk, upper, lower, elbow - s)
	_point(sk, lower, hand, s + u * dist - elbow)


## Bend the fingers of one hand round the grip.
func _grip(sk: Skeleton3D, s: String, curl: Dictionary) -> void:
	var hand: int = _b["hand_" + s]
	if hand < 0:
		return
	var wrist := _gp(sk, hand).origin
	var ki := _pos(sk, "index_01_" + s, wrist)
	var kp := _pos(sk, "pinky_01_" + s, wrist)
	if ki.distance_to(kp) < 0.0001:
		return
	var f := _frame(wrist, ki, kp, _pos(sk, "thumb_03_" + s, ki))
	var axis := f.y.cross(f.z).normalized()   # turning about it moves fingers into the palm
	for finger in FINGERS:
		var angles: Array = curl[finger]
		for j in 3:
			var bone: int = _b.get("%s_0%d_%s" % [finger, j + 1, s], -1)
			if bone >= 0:
				_turn(sk, bone, Quaternion(axis, float(angles[j])), amount)


## A hand's frame from wrist, index and pinky knuckles and thumb tip:
## x across the knuckles (pinky to index), y along the hand, z out of the palm.
static func _frame(wrist: Vector3, ki: Vector3, kp: Vector3, thumb: Vector3) -> Basis:
	var along := ((ki + kp) * 0.5 - wrist).normalized()
	var across := ki - kp
	across = (across - along * across.dot(along)).normalized()
	var palm := along.cross(across).normalized()
	# The palm faces the side the thumb tip leans to.
	if palm.dot(thumb - (ki + kp) * 0.5) < 0.0:
		palm = -palm
	return Basis(across, along, palm)


func _pos(sk: Skeleton3D, key: String, fallback: Vector3) -> Vector3:
	var bone: int = _b.get(key, -1)
	return _gp(sk, bone).origin if bone >= 0 else fallback


func _rest_pos(sk: Skeleton3D, key: String, fallback: Vector3) -> Vector3:
	var bone: int = _b.get(key, -1)
	return sk.get_bone_global_rest(bone).origin if bone >= 0 else fallback


## Skeleton units per metre (the scans are in centimetres).
func _scale(sk: Skeleton3D) -> float:
	var s := sk.global_transform.basis.get_scale().x
	return 1.0 / s if s > 0.0 else 1.0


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
