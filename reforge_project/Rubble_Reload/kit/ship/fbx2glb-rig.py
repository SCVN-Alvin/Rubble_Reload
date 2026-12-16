# fbx2glb-rig.py — Blender batch: a skinned FBX character (mesh + armature) and its animation clips → one glb.
# Kit (new in 003; fbx2glb.py covers static mesh libraries). The rig keeps its own transforms and the armature's rest
# pose; each clip is an FBX that carries the same armature (Mixamo-style exports such as BM008's `Walking (1).fbx`),
# its action renamed to the clip name. Materials and textures are not exported (the project's materials.json drives
# the look); vertex colours are dropped (an alpha-0 colour attribute would alpha-test the mesh out of shadow maps).
# usage: Blender -b --python fbx2glb-rig.py -- <out.glb> <mesh name> <character.fbx> [<clip name>=<clip.fbx> ...]
#   the character FBX may itself be a clip FBX (its first action is then dropped unless named as a clip too);
#   `*=<file.fbx>` keeps every action of that FBX, each under its own name ("Armature|Idle" → Idle; the editor's import
#   of a character with its own animations passes the character itself so)
import bpy, os, sys
import numpy as np
from io_scene_fbx import parse_fbx
from io_scene_fbx.fbx_utils import RIGHT_HAND_AXES, units_blender_to_fbx_factor
from bpy_extras.io_utils import axis_conversion
from mathutils import Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
out, mesh_name, character = argv[0], argv[1], argv[2]
clips = [a.split("=", 1) for a in argv[3:]]
bpy.ops.wm.read_factory_settings(use_empty=True)

def import_fbx(path):
    before_obj, before_act = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=path, use_anim=True, ignore_leaf_bones=True, automatic_bone_orientation=False, use_custom_normals=True)
    return [o for o in bpy.data.objects if o not in before_obj], [a for a in bpy.data.actions if a not in before_act]

def fbx_binds(path):
    """{mesh name: {bone name: its TransformLink}}: the pose each mesh of the FBX was bound in (its skin clusters'
    bone matrices, FBX global space, column vectors); and the file's axes and unit scale"""
    root, _ = parse_fbx.parse(path)
    sec = {e.id: e for e in root.elems}
    objs = sec[b"Objects"].elems
    name = lambda e: e.props[1].split(b"\x00")[0].decode("utf-8", "replace")
    models = {e.props[0]: name(e) for e in objs if e.id == b"Model"}
    clusters = {e.props[0]: e for e in objs if e.id == b"Deformer" and e.props[2] == b"Cluster"}
    parent, kids = {}, {}
    for c in sec[b"Connections"].elems:
        if c.props[0] == b"OO": parent.setdefault(c.props[1], []).append(c.props[2]); kids.setdefault(c.props[2], []).append(c.props[1])
    out = {}
    for cid, cl in clusters.items():
        bone = next((models[k] for k in kids.get(cid, []) if k in models), None)
        skin = parent.get(cid, [None])[0]; geom = parent.get(skin, [None])[0]
        mesh = next((models[p] for p in parent.get(geom, []) if p in models), None)
        tl = next((e for e in cl.elems if e.id == b"TransformLink"), None)
        if bone and mesh and tl is not None: out.setdefault(mesh, {})[bone] = np.array(tl.props[0], dtype=float).reshape(4, 4).T
    gs = next((e for e in sec[b"GlobalSettings"].elems if e.id == b"Properties70"), None)
    P = {e.props[0]: e.props[4] for e in (gs.elems if gs else []) if len(e.props) > 4}
    axes = ((P.get(b"UpAxis", 1), P.get(b"UpAxisSign", 1)), (P.get(b"FrontAxis", 2), P.get(b"FrontAxisSign", 1)), (P.get(b"CoordAxis", 0), P.get(b"CoordAxisSign", 1)))
    return out, (axes, float(P.get(b"UnitScaleFactor", 1.0)))

def own_binds(arm, meshes, path):
    """Each mesh of an FBX keeps the pose it was bound in (Unity's bindposes, one set per mesh), but Blender's armature
    has one rest pose (one mesh's, or the file's bind pose): a mesh bound in another (Customer2's body and trousers in
    an A-pose, its shirt and shoes, which gave the rest, in a T-pose) stood right at rest but bent 55° wrong at the
    shoulders as soon as a clip moved the arms; moving its vertices into the rest pose instead blended each vertex's
    bones twice and swelled the shoulders. Such a mesh keeps its vertices and gets a skin of its own (`own_skins`):
    {mesh object: {bone: rest · bind⁻¹}}, in the armature's space."""
    try: binds, axes = fbx_binds(path)
    except Exception as e: print(f"[fbx2glb-rig] binds not read ({e}): one skin for every mesh"); return {}
    # FBX global space → this armature's space: the import's own axis and unit conversion (as io_scene_fbx makes it from
    # the file's GlobalSettings), then the armature object's inverse
    up, fw = {v: k for k, v in RIGHT_HAND_AXES.items()}.get(axes[0], ("Z", "Y"))
    gm = Matrix.Scale(axes[1] / units_blender_to_fbx_factor(bpy.context.scene), 4) @ axis_conversion(from_forward=fw, from_up=up).to_4x4()
    G = np.linalg.inv(np.array(arm.matrix_world)) @ np.array(gm)
    R = {b.name: np.array(b.matrix_local) for b in arm.data.bones}
    size = max((np.linalg.norm(m[:3, 3]) for m in R.values()), default=1.0) or 1.0
    out = {}
    for ob in meshes:
        tls = binds.get(ob.name)
        if not tls: continue
        D = {n: R[n] @ np.linalg.inv(G @ tl) for n, tl in tls.items() if n in R}
        if all(np.abs(d[:3, :3] - np.eye(3)).max() < 1e-3 and np.abs(d[:3, 3]).max() < 1e-4 * size for d in D.values()): continue
        out[ob] = D
    return out

def own_skins(glb, arm, moves):
    """The exported glb's meshes bound in another pose than the rest get a skin each: the same joints, inverse bind
    matrices of their own pose (glTF: IBM' = IBM · Wa · (rest · bind⁻¹) · Wa⁻¹, Wa the armature's space in glTF's)"""
    import json, struct
    b = open(glb, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl]); bl = struct.unpack("<I", b[20 + jl:24 + jl])[0]
    bin_ = bytearray(b[28 + jl:28 + jl + bl])
    yup = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]], dtype=float)
    Wa = yup @ np.array(arm.matrix_world); Wi = np.linalg.inv(Wa)
    byname = {ob.name: D for ob, D in moves.items()}
    done = []
    for node in j["nodes"]:
        D = byname.get(node.get("name"))
        if D is None or "skin" not in node: continue
        sk = j["skins"][node["skin"]]; a = j["accessors"][sk["inverseBindMatrices"]]; bv = j["bufferViews"][a["bufferView"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        ibm = np.frombuffer(bytes(bin_[off:off + 64 * a["count"]]), dtype=np.float32).reshape(-1, 4, 4).transpose(0, 2, 1).astype(float)
        names = [j["nodes"][k]["name"] for k in sk["joints"]]
        new = np.array([ibm[i] @ Wa @ D[n] @ Wi if n in D else ibm[i] for i, n in enumerate(names)])
        while len(bin_) % 4: bin_.append(0)
        start = len(bin_); bin_ += new.transpose(0, 2, 1).astype(np.float32).tobytes()
        j["bufferViews"].append({"buffer": 0, "byteOffset": start, "byteLength": 64 * len(new)})
        j["accessors"].append({"bufferView": len(j["bufferViews"]) - 1, "componentType": 5126, "count": len(new), "type": "MAT4"})
        j["skins"].append({**{k: v for k, v in sk.items() if k != "inverseBindMatrices"}, "name": f"{sk.get('name', 'skin')}:{node['name']}", "inverseBindMatrices": len(j["accessors"]) - 1})
        node["skin"] = len(j["skins"]) - 1; done.append(node["name"])
    if not done: return []
    while len(bin_) % 4: bin_.append(0)
    j["buffers"][0]["byteLength"] = len(bin_)
    js = json.dumps(j, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    body = struct.pack("<I", len(js)) + b"JSON" + js + struct.pack("<I", len(bin_)) + b"BIN\x00" + bytes(bin_)
    open(glb, "wb").write(struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body)
    print(f"[fbx2glb-rig] a skin of their own (bound in another pose than the rest in the FBX): {', '.join(done)}")
    return done

objs, acts = import_fbx(character)
arm = next(o for o in objs if o.type == "ARMATURE")
moves = own_binds(arm, [o for o in objs if o.type == "MESH"], character)
mesh = next(o for o in objs if o.type == "MESH")
mesh.name = mesh_name; mesh.data.name = mesh_name
for a in acts: bpy.data.actions.remove(a)
arm.animation_data_clear()

def posed(rig, act, tol=1e-3):
    """the action moves a bone of `rig` away from its rest (its values at its first frame)"""
    rig.animation_data_create(); was = rig.animation_data.action
    rig.animation_data.action = act
    bpy.context.scene.frame_set(int(act.frame_range[0]))
    moved = any(abs(pb.matrix_basis[i][j] - (1.0 if i == j else 0.0)) > tol for pb in rig.pose.bones for i in range(4) for j in range(4))
    rig.animation_data.action = was
    for pb in rig.pose.bones: pb.matrix_basis.identity()
    return moved

kept = []
for name, path in clips:
    o2, a2 = import_fbx(path)
    if name == "*":
        # its clips; a clip of one frame only when it holds the bones away from their rest (Unity's pose clip, a
        # character's HoldingBigCat: Take 001, one frame); a model's one-frame take is its rest pose, left out
        keep = [a for a in a2 if a.frame_range[1] > a.frame_range[0] or posed(arm, a)]
        for a in keep: a.name = a.name.split("|")[-1]
    else:
        keep = [max(a2, key=lambda a: a.frame_range[1] - a.frame_range[0])] if a2 else []
        for a in keep: a.name = name
    for a in a2:
        if a not in keep: bpy.data.actions.remove(a)
    for o in o2: bpy.data.objects.remove(o, do_unlink=True)
    # an NLA track per clip so the exporter writes each as its own animation
    if not arm.animation_data: arm.animation_data_create()
    for act in keep:
        act.use_fake_user = True
        tr = arm.animation_data.nla_tracks.new(); tr.name = act.name
        tr.strips.new(act.name, int(act.frame_range[0]), act)
        kept.append(act.name)

for m in list(bpy.data.materials): bpy.data.materials.remove(m)
for img in list(bpy.data.images): bpy.data.images.remove(img)
if mesh.data.color_attributes:
    for c in list(mesh.data.color_attributes): mesh.data.color_attributes.remove(c)

bpy.ops.export_scene.gltf(
    filepath=out, export_format="GLB", export_yup=True, export_apply=False,
    export_animations=True, export_animation_mode="NLA_TRACKS", export_skins=True, export_materials="NONE",
    export_normals=True, export_texcoords=True, export_tangents=False, export_vertex_color="NONE",
    export_def_bones=False, export_rest_position_armature=True, export_anim_single_armature=True,
)
own_skins(out, arm, moves)
print(f"[fbx2glb-rig] {os.path.basename(out)}: {mesh_name}, {len(arm.data.bones)} bones, clips {kept}, {os.path.getsize(out)//1024} KB")
