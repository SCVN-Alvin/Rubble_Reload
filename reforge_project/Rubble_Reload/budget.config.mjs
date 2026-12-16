// `yarn budget` settings for the kit's check/budget.mjs (size, 0 requests, no editor code D-040, draws per view). Markers:
// strings only dev code holds ("pk-tune:" Tune's live values, "x-pk-page" the one-editor-page rule) and "_Player_MoveSpeed",
// a `ref` of assets/config.spec.json: the config's description never ships (Q-E-7)
export default {
  html: "dist/index.html",
  limit: 3_500_000,
  views: [{ name: "start" }],
  markers: ["__edit/", "tile a texture by the metre", "a slope, a roof, a ramp", "edit:sceneCamera", "edit:preview", "edit:zone", "edit:shots", "edit:outline", "edit:selmask", "editOutline", "Back to edit", "Edit mode", "startEditor", "Compare side by side", "?option=", "Note on the selection", "x-pk-edit", "Box collider", "pk-capture", "studioOrigin", "pk-tune:", "x-pk-page", "_Player_MoveSpeed"],
  sentinel: "[start] scene ready",
};
