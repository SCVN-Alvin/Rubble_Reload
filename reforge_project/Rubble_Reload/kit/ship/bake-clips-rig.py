# bake-clips-rig.py — Blender batch: a skinned FBX character (mesh + armature) and the clips of ANOTHER rig of the same
# bone names (a glb or an FBX, e.g. a playable's player.glb) baked onto this armature → one glb (rig + clips), as
# fbx2glb-rig.py writes it. Kit (new 2026-11-04). Two Mixamo-style rigs share bone names but not always their bones'
# axes (a different export, T-pose against arms down): copying the keys, or the runtime's rest-pose fix
# (systems/anim.ts `borrowed`), then twists the arms. Here every frame of every clip is sampled on the source and each
# bone's rotation away from its own rest, in world space, is put on the same-named bone from ITS rest (turned first to
# the source's rest frame, direction and roll: the two rests may be different poses); the hips' motion
# is scaled by the two hips' heights. Bones only one rig has keep their rest. Materials and textures are not exported
# (the project's materials.json drives the look); vertex colours are dropped (see fbx2glb-rig.py).
# usage: Blender -b --python bake-clips-rig.py -- <out.glb> <mesh name> <character.fbx> <clips source .glb|.fbx> [clip ...]
#   (no clip named: every clip of the source)
import bpy, os, sys
from mathutils import Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
out, mesh_name, character, source = argv[:4]
only = set(argv[4:])
bpy.ops.wm.read_factory_settings(use_empty=True)

def imp(path):
    bo, ba = set(bpy.data.objects), set(bpy.data.actions)
    if path.lower().endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=path, use_anim=True, ignore_leaf_bones=True, automatic_bone_orientation=False, use_custom_normals=True)
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in bo], [a for a in bpy.data.actions if a not in ba]

dobjs, dacts = imp(character)
dst = next(o for o in dobjs if o.type == "ARMATURE")
mesh = next(o for o in dobjs if o.type == "MESH")
mesh.name = mesh_name; mesh.data.name = mesh_name
for a in dacts: bpy.data.actions.remove(a)
dst.animation_data_clear()

sobjs, sacts = imp(source)
src = next(o for o in sobjs if o.type == "ARMATURE")
clips = [a for a in sacts if not only or a.name in only]
scene = bpy.context.scene

shared = [b.name for b in dst.data.bones if b.name in src.pose.bones]
if not shared: sys.exit(f"[bake-clips-rig] no bone of {os.path.basename(character)} has a name in {os.path.basename(source)}'s rig: nothing to bake")
order = sorted(shared, key=lambda n: len(dst.data.bones[n].parent_recursive))  # parents before children
srest = {n: src.matrix_world @ src.data.bones[n].matrix_local for n in shared}
drest = {n: dst.matrix_world @ dst.data.bones[n].matrix_local for n in shared}
# the two rests need not be one pose (arms down against a T-pose): each bone's rest is first turned to the source's
# rest frame whole, its direction and its roll about the bone (Mixamo-style rigs give the same bones the same local axes;
# a rig with other axes is not handled), then the source's motion away from its rest is put on it. Swinging only the
# direction (rotation_difference) left the forearms rolled 35° and the hands 20° off (Customer_Human on 001's miner)
align = {n: srest[n].to_quaternion() @ drest[n].to_quaternion().inverted() for n in shared}
hips = "Hips" if "Hips" in shared else order[0]
sh, dh = srest[hips].translation.z, drest[hips].translation.z
ratio = dh / sh if abs(sh) > 1e-6 else 1.0
for b in dst.pose.bones: b.rotation_mode = "QUATERNION"
if not dst.animation_data: dst.animation_data_create()
if src.animation_data: src.animation_data.action = None
else: src.animation_data_create()

baked = []
for act in clips:
    src.animation_data.action = act
    f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    for pb in dst.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    new = bpy.data.actions.new(act.name); new.use_fake_user = True
    dst.animation_data.action = new
    prev = {}
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        for n in order:
            sw = src.matrix_world @ src.pose.bones[n].matrix
            rot = (sw.to_quaternion() @ srest[n].to_quaternion().inverted()) @ align[n] @ drest[n].to_quaternion()
            pb = dst.pose.bones[n]
            cur = dst.matrix_world @ pb.matrix
            loc = drest[n].translation + (sw.translation - srest[n].translation) * ratio if n == hips else cur.translation
            pb.matrix = dst.matrix_world.inverted() @ (Matrix.Translation(loc) @ rot.to_matrix().to_4x4() @ Matrix.Diagonal(cur.to_scale()).to_4x4())
            bpy.context.view_layer.update()
            q = pb.rotation_quaternion
            if n in prev and prev[n].dot(q) < 0: pb.rotation_quaternion = -q  # the shorter way round, frame to frame
            prev[n] = pb.rotation_quaternion.copy()
            pb.keyframe_insert("rotation_quaternion", frame=f)
            if n == hips: pb.keyframe_insert("location", frame=f)
    dst.animation_data.action = None
    tr = dst.animation_data.nla_tracks.new(); tr.name = act.name
    tr.strips.new(act.name, f0, new)
    baked.append((act.name, f1 - f0))

for o in sobjs: bpy.data.objects.remove(o, do_unlink=True)
for a in sacts: bpy.data.actions.remove(a)
for pb in dst.pose.bones: pb.matrix_basis = Matrix.Identity(4)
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
print(f"[bake-clips-rig] {os.path.basename(out)}: {mesh_name}, {len(dst.data.bones)} bones ({len(shared)} shared), hips x{ratio:.3f}, clips {baked}, {os.path.getsize(out)//1024} KB")
