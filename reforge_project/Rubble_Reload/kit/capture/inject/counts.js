// counts.js — in the page: the scene's counts that must level off over a long session (G-9: meshes, materials,
// textures, animation groups, skeletons, particle systems, geometries), with the time since the page started.
() => {
  const sc = pk.scene;
  return JSON.stringify({ t: Math.round(performance.now() / 1000), meshes: sc.meshes.length, materials: sc.materials.length, textures: sc.textures.length, groups: sc.animationGroups.length, skeletons: sc.skeletons.length, particles: sc.particleSystems.length, geometries: sc.geometries.length });
}
