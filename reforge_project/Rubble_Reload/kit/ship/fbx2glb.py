# fbx2glb.py — Blender batch: original FBX files → one glb per asset family (a project's families JSON).
# Kit (lifted from v2's tools/fbx2glb.py; the families file is an argument).
#
# (Characters are not converted here: their rigs come with the Unity-authored clips, see anim-extract.mjs.)
# Each glb is a mesh library: every FBX node becomes a glb node at identity whose mesh is in that
# node's local space moved onto the node's pivot (as Unity's FBX importer leaves it, fbx_pivots), named as Unity names the mesh. The
# runtime places meshes by name from assets/layout.json. Object transforms are therefore NOT
# applied; the FBX axis conversion is baked into the mesh data (bake_space_transform), which is what
# Unity does too. Materials and textures are not exported (assets/materials.json drives the look); a mesh keeps one
# primitive per material slot, Unity's sub-meshes, drawn with the layout node's mats in order.
# An entry's "keepNode": true keeps the turn the axis conversion leaves on the node, baked into the mesh: Unity's Mesh
# asset as mesh particles draw it (FX_MSH_Sphere_Half_AA: Unity's bounds stand on +Y, the node-local data lies on its
# side), for a mesh no layout node places. A family's "colors": true keeps the meshes' vertex colours (an FX mesh's fade).
#
# usage: Blender -b --python fbx2glb.py -- <families.json> <fbx dir> <out dir> [family ...]
import bpy, json, os, re, sys
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1:]
families_file, fbx_dir, out_dir = argv[0], argv[1], argv[2]
only = set(argv[3:])
families = json.load(open(families_file))
os.makedirs(out_dir, exist_ok=True)

def fbx_pivots(path, scale):
    """each Model's pivot (RotationPivot, else ScalingPivot: Maya's) as a point in the Blender mesh data's space, by
    node name. Unity's FBX importer moves a mesh onto its pivot (the Mesh asset's data is the file's minus the pivot,
    the GameObject stands on the pivot); Blender's keeps the pivot in the node's matrix, where it cancels out, and the
    vertices where the file has them. The matrix is the importer's own (file units, file axes, `scale`), the one
    bake_space_transform bakes into the data. (2026-12-05: Bush.fbx's flowers floated 1.5 m over the hedges, its
    corner piece stood 4 m off its corner: every part of the file drawn around the file's origin, not its own.)"""
    from io_scene_fbx import parse_fbx
    from io_scene_fbx.fbx_utils import RIGHT_HAND_AXES, units_blender_to_fbx_factor
    from bpy_extras.io_utils import axis_conversion
    root, _ = parse_fbx.parse(path)
    first = lambda e, i: next((c for c in e.elems if c.id == i), None) if e else None
    def props(e):
        p = first(e, b"Properties70")
        return {c.props[0]: c.props[4:] for c in (p.elems if p else [])}
    g = props(first(root, b"GlobalSettings"))
    num = lambda k, d: g[k][0] if k in g else d
    s = scale * num(b"UnitScaleFactor", 1.0) / units_blender_to_fbx_factor(bpy.context.scene)
    # the importer's defaults when a setting is missing (import_fbx.py)
    key = ((num(b"UpAxis", 2), num(b"UpAxisSign", 1)), (num(b"FrontAxis", 1), num(b"FrontAxisSign", 1)), (num(b"CoordAxis", 0), num(b"CoordAxisSign", 1)))
    up, fwd = {v: k for k, v in RIGHT_HAND_AXES.items()}.get(key, ("Z", "Y"))
    m = Matrix.Scale(s, 4) @ axis_conversion(from_forward=fwd, from_up=up).to_4x4()
    out = {}
    for e in (first(root, b"Objects").elems if first(root, b"Objects") else []):
        if e.id != b"Model":
            continue
        p = props(e)
        piv = next((v[:3] for k in (b"RotationPivot", b"ScalingPivot") if (v := p.get(k)) and any(abs(x) > 1e-6 for x in v[:3])), None)
        if piv:
            out[e.props[1].split(b"\x00")[0].decode()] = m @ Vector(piv)
    return out

def find_fbx(name):
    for f in os.listdir(fbx_dir):
        if f.lower() == (name + ".fbx").lower():
            return os.path.join(fbx_dir, f)
    raise FileNotFoundError(name)

report = {}
on_pivot = {}
for family, spec in families.items():
    if only and family not in only:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    names = []
    for entry in spec["fbx"]:
        name, opts = (entry, {}) if isinstance(entry, str) else (entry["name"], entry)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.fbx(
            filepath=find_fbx(name),
            bake_space_transform=True,
            use_anim=False,
            use_custom_normals=True,
            global_scale=opts.get("scale", 1.0),
            ignore_leaf_bones=True,
            automatic_bone_orientation=False,
        )
        new = [o for o in bpy.data.objects if o not in before]
        pivots, moved = fbx_pivots(find_fbx(name), opts.get("scale", 1.0)), set()
        bpy.context.view_layer.update()
        piv_of = lambda o: pivots.get(re.sub(r"\.\d{3}$", "", o.name), Vector((0, 0, 0)))
        # each mesh's place in its model as Unity builds the model's prefab (glb node extras "place", Unity's axes: pos,
        # rot x y z w, scl): the node's own matrix standing on its pivot, in the space of the file's one top-level node
        # when there is one (Unity folds it into the prefab's root, preserveHierarchy off) or the file's. What a layout
        # gives a part of a model placed whole (the editor's drop of a model, a Unity prefab of the model); a part
        # Unity places by its own transform (a MeshFilter on a GameObject) needs none. The loader bakes a node's own
        # transform into the vertices (assets.ts), so the place rides in the extras, the node stays at identity
        tops = [o for o in new if o.parent is None and o.type != "ARMATURE"]
        frame = (tops[0].matrix_world @ Matrix.Translation(piv_of(tops[0]))).inverted() if len(tops) == 1 else Matrix.Identity(4)
        to_unity = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))  # Unity x = -x, y = z, z = -y (fbx-bounds.py)
        for o in new:
            if o.type == "MESH" and not opts.get("keepNode") and not (o.parent and o.parent.type == "ARMATURE"):
                loc, q, sc = (to_unity @ frame @ o.matrix_world @ Matrix.Translation(piv_of(o)) @ to_unity.inverted()).decompose()
                o["place"] = {"pos": [round(v, 5) for v in loc], "rot": [round(v, 6) for v in (q.x, q.y, q.z, q.w)], "scl": [round(v, 5) for v in sc]}
        for o in new:
            o["fbx"] = name
            piv = pivots.get(re.sub(r"\.\d{3}$", "", o.name))
            if o.type == "MESH" and piv is not None and o.data not in moved and not opts.get("keepNode") and not (o.parent and o.parent.type == "ARMATURE"):
                # the mesh on its own pivot, as Unity's Mesh asset (fbx_pivots); a mesh particle's keepNode data and a
                # skinned mesh keep the file's as before
                o.data.transform(Matrix.Translation(-piv))
                moved.add(o.data)
                on_pivot[family] = on_pivot.get(family, 0) + 1
            if o.type == "MESH" and opts.get("keepNode") and not o.parent:
                # the mesh as Unity's own Mesh asset holds it (what mesh particles draw, with no GameObject to turn
                # them): the node's turn and scale the axis conversion left on it baked into the data, not dropped
                o.data.transform(o.matrix_basis)
                o.matrix_basis = Matrix.Identity(4)
            if o.type == "MESH" and opts.get("bakeAxis"):
                # Unity imported this file with bakeAxisConversion: its mesh is turned 180° about up
                o.data.transform(Matrix.Rotation(3.141592653589793, 4, "Z"))
            if o.type == "MESH":
                # Unity names the mesh after the FBX node; keep the node name on the mesh data too. An entry's
                # "rename" ({node: new name}) resolves clashes with meshes of other families (the runtime finds meshes by name)
                if o.name in opts.get("rename", {}): o.name = opts["rename"][o.name]
                o.data.name = o.name
                names.append(o.name)
        if spec.get("drop"):
            for o in new:
                if o.name in spec["drop"]:
                    bpy.data.objects.remove(o, do_unlink=True)
        if opts.get("post"):
            # a project script that derives meshes from this file's (node-local, Blender z-up) mesh data, e.g. a
            # variant built from a model's own parts: run with `objects` (this file's objects by name) and `names`
            # (append any mesh it adds)
            # `find_fbx` gives other FBX files of the same folder (parts taken from another model)
            exec(open(opts["post"]).read(), {"bpy": bpy, "objects": {o.name: o for o in new if o.name in bpy.data.objects}, "names": names, "fbx": name, "find_fbx": find_fbx})
    # Reset object transforms to identity (mesh data stays node-local, as Unity keeps it); armatures too.
    for o in bpy.data.objects:
        if o.type in ("MESH", "EMPTY") and not (o.parent and o.parent.type == "ARMATURE"):
            o.matrix_basis = Matrix.Identity(4)
        if o.type == "MESH" and o.parent and o.parent.type != "ARMATURE":
            o.parent = None
            o.matrix_basis = Matrix.Identity(4)
    # Strip materials and textures (the runtime assigns its own)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)
    if spec.get("colors"):
        # the glTF exporter writes a colour as linear (from Blender's sRGB bytes); Unity's Gamma projects draw the bytes as
        # they are: store the sRGB values as the linear ones, so the file holds the numbers Unity uses
        for me in bpy.data.meshes:
            for attr in me.color_attributes:
                vals = [tuple(d.color_srgb) for d in attr.data]
                for d, v in zip(attr.data, vals):
                    d.color = v
    out = os.path.join(out_dir, family + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_animations=False,
        export_skins=spec.get("skins", False),
        # one primitive per material slot (Unity's sub-meshes: a machine's body and its glass), no material written: the
        # runtime joins a node's primitives back into one mesh with a sub-mesh each, drawn with the layout's mats[i]
        export_materials="PLACEHOLDER",
        export_normals=True,
        export_texcoords=True,
        export_tangents=False,
        # a colour attribute with alpha 0 would alpha-test the mesh out of shadow maps; a family's "colors": true keeps the
        # active one (FX meshes fade by it: Unity's particle shaders multiply it in)
        export_vertex_color="ACTIVE" if spec.get("colors") else "NONE",
        export_extras=True,
        export_def_bones=False,
        export_rest_position_armature=True,
    )
    report[family] = {"meshes": names, "bytes": os.path.getsize(out), "onPivot": on_pivot.get(family, 0)}
    print(f"[fbx2glb] {family}: {len(names)} meshes, {os.path.getsize(out)//1024} KB" + (f", {on_pivot[family]} moved onto their pivots" if on_pivot.get(family) else ""))

print("FBX2GLB_REPORT " + json.dumps(report))
