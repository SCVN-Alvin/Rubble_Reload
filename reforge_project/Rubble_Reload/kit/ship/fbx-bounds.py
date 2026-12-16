# fbx-bounds.py — the size of each mesh in FBX files and the sides it leaves open, for unity-map.mjs's top-down plan
# (D-110, D-114): each file imported as Unity would (file units applied, axis conversion baked in), each mesh object's
# bounding box measured in world space, and its faces' area summed by which way they face (+x, -x, +z, -z). A side with
# almost no faces is open: a rock or cliff made for one camera angle, its back cut away (S6: rocks placed in our view
# showed their open backs). Sizes and sides are written in Unity's axes (x right, y up, z forward; Blender's -x, z, y).
# usage (through the kit's wrapper): node kit/ship/blender.mjs fbx-bounds.py <out.json> <file.fbx> [<file.fbx> …]
import bpy, sys, json, mathutils

args = sys.argv[sys.argv.index("--") + 1:]
out, files = args[0], args[1:]
# Blender (right-handed, z up) to Unity (left-handed, y up): Unity x = -Blender x, Unity z = -Blender y (checked against
# Bulldozer Master's placed rock walls, whose open backs face away from the camera in every released playable)
SIDES = {"+x": mathutils.Vector((-1, 0, 0)), "-x": mathutils.Vector((1, 0, 0)), "+z": mathutils.Vector((0, -1, 0)), "-z": mathutils.Vector((0, 1, 0))}


def sides(objs):
    """face area by the horizontal side it faces, in Unity's axes; the open ones under 8 % of the best covered side"""
    area = {k: 0.0 for k in SIDES}
    for o in objs:
        m = o.matrix_world.to_3x3()
        for p in o.data.polygons:
            n = (m @ p.normal).normalized()
            for k, d in SIDES.items():
                if n.dot(d) > 0.5:
                    area[k] += p.area
    top = max(area.values()) or 1
    return {"area": {k: round(v / top, 3) for k, v in area.items()}, "open": [k for k, v in area.items() if v < 0.08 * top]}


result = {}
for f in files:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.ops.import_scene.fbx(filepath=f, use_custom_normals=False, bake_space_transform=True, automatic_bone_orientation=False, ignore_leaf_bones=True)
    except Exception as e:
        result[f] = {"error": str(e)[:200]}
        continue
    meshes, open_by, lo_all, hi_all, objs = {}, {}, None, None, []
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        objs.append(o)
        pts = [o.matrix_world @ mathutils.Vector(c) for c in o.bound_box]
        lo = [min(p[i] for p in pts) for i in range(3)]
        hi = [max(p[i] for p in pts) for i in range(3)]
        meshes[o.name] = [round(hi[0] - lo[0], 3), round(hi[2] - lo[2], 3), round(hi[1] - lo[1], 3)]
        open_by[o.name] = sides([o])
        lo_all = lo if lo_all is None else [min(a, b) for a, b in zip(lo_all, lo)]
        hi_all = hi if hi_all is None else [max(a, b) for a, b in zip(hi_all, hi)]
    if lo_all is None:
        result[f] = {"error": "no mesh"}
        continue
    result[f] = {"all": [round(hi_all[0] - lo_all[0], 3), round(hi_all[2] - lo_all[2], 3), round(hi_all[1] - lo_all[1], 3)], "meshes": meshes, "sides": sides(objs), "meshSides": open_by}
    print(f"[fbx-bounds] {f}: {result[f]['all']} ({len(meshes)} meshes), open {result[f]['sides']['open'] or 'none'}")
with open(out, "w") as fh:
    json.dump(result, fh, indent=1)
print(f"[fbx-bounds] wrote {out}: {len(files)} files")
