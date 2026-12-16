// freeze.js — in the page: stop the render loop and step the game a fixed number of frames with a seeded random and
// every playing clip reset to its first frame, so two loads (or two builds) render the same state to the pixel. Uses
// the test handle's tick(dt) (the project's frame without rAF) when it has one, else scene.render(). 009 M7a: the size
// pass's before/after frames, identical outside the CSS joystick pulse. Returns the scene's animation group count.
(frames = 180, dt = 1 / 60, seed = 7) => {
  const { engine, scene } = pk;
  engine.stopRenderLoop();
  scene.useConstantAnimationDeltaTime = true;
  for (const g of scene.animationGroups) if (g.isPlaying) g.goToFrame(g.from);
  let s = seed; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < frames; i++) { if (pk.tick) pk.tick(dt); else scene.render(); }
  return scene.animationGroups.length + " groups";
}
