class_name GrassField
extends Node3D
## Real grass: thousands of little clumps of blades that sway in the wind,
## laid out in chunks so the far ones are skipped. How thick it grows follows
## the graphics quality setting.

const CHUNK := 12.0                         ## metres per chunk side
const DENSITY := [2.5, 6.0, 11.0]          ## clumps per square metre, by quality
const VIEW := [35.0, 55.0, 80.0]            ## metres before grass fades out
const BLADES := 9                          ## blades in a clump

static var _mesh: ArrayMesh
static var _material: ShaderMaterial

const SHADER := """
shader_type spatial;
render_mode cull_disabled, depth_draw_opaque;

uniform vec3 base_color : source_color = vec3(0.09, 0.16, 0.04);
uniform vec3 tip_color : source_color = vec3(0.42, 0.55, 0.2);
uniform vec3 dry_color : source_color = vec3(0.55, 0.5, 0.24);
uniform float wind_strength = 0.11;
uniform float wind_speed = 1.4;

varying float height;
varying float dry;

void vertex() {
	height = UV.y;
	vec3 world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	dry = fract(sin(dot(floor(world.xz * 0.4), vec2(12.9898, 78.233))) * 43758.5453);
	float gust = sin(world.x * 0.15 + TIME * wind_speed * 0.6) * 0.5 + 0.5;
	float sway = sin(world.x * 0.9 + world.z * 0.7 + TIME * wind_speed * 2.3) * 0.35
			+ sin(world.z * 1.7 - TIME * wind_speed * 3.1) * 0.15;
	float bend = height * height * wind_strength * (0.4 + gust);
	VERTEX.x += (sway + 0.6 * gust) * bend;
	VERTEX.z += sway * 0.5 * bend;
}

void fragment() {
	vec3 tip = mix(tip_color, dry_color, smoothstep(0.75, 1.0, dry) * 0.6);
	ALBEDO = mix(base_color, tip, smoothstep(0.0, 1.0, height));
	ROUGHNESS = 0.85;
	SPECULAR = 0.25;
	BACKLIGHT = vec3(0.25, 0.3, 0.1) * height;
	AO = mix(0.3, 1.0, height);
	AO_LIGHT_AFFECT = 0.6;
}
"""


## Fill `area` (on the ground, y = its top) with grass, keeping clear of
## the circles in `avoid` ([Vector3 centre, radius] pairs).
func grow(area: AABB, avoid: Array = [], seed_value: int = 1) -> void:
	var q := clampi(Settings.quality, 0, DENSITY.size() - 1)
	var density: float = DENSITY[q]
	var view: float = VIEW[q]
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var x := area.position.x
	while x < area.end.x:
		var z := area.position.z
		while z < area.end.z:
			var w := minf(CHUNK, area.end.x - x)
			var d := minf(CHUNK, area.end.z - z)
			_chunk(Vector3(x, area.position.y, z), w, d, density, view, avoid, rng)
			z += CHUNK
		x += CHUNK


func _chunk(corner: Vector3, w: float, d: float, density: float, view: float, avoid: Array,
		rng: RandomNumberGenerator) -> void:
	var xfs: Array[Transform3D] = []
	var count := int(w * d * density)
	for i in count:
		var p := corner + Vector3(rng.randf() * w, 0, rng.randf() * d)
		var blocked := false
		for a in avoid:
			if Vector2(p.x - a[0].x, p.z - a[0].z).length() < a[1]:
				blocked = true
				break
		if blocked:
			continue
		var s := rng.randf_range(0.7, 1.3)
		var b := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(s, s * rng.randf_range(0.8, 1.25), s))
		xfs.append(Transform3D(b, p))
	if xfs.is_empty():
		return
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = clump()
	mm.instance_count = xfs.size()
	for i in xfs.size():
		mm.set_instance_transform(i, xfs[i])
	var mmi := MultiMeshInstance3D.new()
	mmi.name = "Grass"
	mmi.multimesh = mm
	mmi.material_override = material()
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	mmi.visibility_range_end = view
	mmi.visibility_range_end_margin = 8.0
	mmi.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
	add_child(mmi)


## A clump of curved, tapering blades (UV.y is height, 0 at the root).
static func clump() -> ArrayMesh:
	if _mesh:
		return _mesh
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var rng := RandomNumberGenerator.new()
	rng.seed = 42
	const SEGMENTS := 3
	for blade in BLADES:
		var root := Vector3(rng.randf_range(-0.09, 0.09), 0, rng.randf_range(-0.09, 0.09))
		var facing := rng.randf() * TAU
		var side := Vector3(cos(facing), 0, sin(facing))
		var lean := Vector3(-side.z, 0, side.x) * rng.randf_range(0.05, 0.2)
		var height := rng.randf_range(0.22, 0.42)
		var width := rng.randf_range(0.018, 0.03)
		var prev_l := Vector3.ZERO
		var prev_r := Vector3.ZERO
		for sgm in SEGMENTS + 1:
			var t := float(sgm) / SEGMENTS
			var centre := root + Vector3(0, height * t, 0) + lean * t * t
			var half := width * (1.0 - t)
			var l := centre - side * half
			var r := centre + side * half
			if sgm > 0:
				var t0 := float(sgm - 1) / SEGMENTS
				var n := side.cross(Vector3.UP + lean).normalized()
				_vert(st, prev_l, t0, n)
				_vert(st, prev_r, t0, n)
				_vert(st, r, t, n)
				_vert(st, prev_l, t0, n)
				_vert(st, r, t, n)
				_vert(st, l, t, n)
			prev_l = l
			prev_r = r
	_mesh = st.commit()
	return _mesh


static func _vert(st: SurfaceTool, v: Vector3, t: float, n: Vector3) -> void:
	st.set_normal((n + Vector3.UP * 0.8).normalized())  # soft, sky-facing light
	st.set_uv(Vector2(0.5, t))
	st.add_vertex(v)


static func material() -> ShaderMaterial:
	if _material:
		return _material
	var sh := Shader.new()
	sh.code = SHADER
	_material = ShaderMaterial.new()
	_material.shader = sh
	return _material
