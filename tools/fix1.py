
p='src/main.js'
s=open(p).read()
s=s.replace("deskFlashHolder.position.set(0.18, -0.2, -0.25);","deskFlashHolder.position.set(0.26, -0.3, -0.55);\ndeskFlashHolder.scale.setScalar(0.8);")
s=s.replace("const hemi = new THREE.HemisphereLight(0x8a96b8, 0x2a2018, 0.55);","const hemi = new THREE.HemisphereLight(0x8a96b8, 0x2a2018, 0.85);")
s=s.replace("const moonLight = new THREE.DirectionalLight(0x7d8cb8, 0.35);","const moonLight = new THREE.DirectionalLight(0x7d8cb8, 0.55);")
s=s.replace("Press the trigger or Enter\\nto play again.'", "Press the trigger or Enter to play again.'")
s=s.replace("const clock = new THREE.Clock();","let lastFrameTime = performance.now();")
s=s.replace("const dt = Math.min(0.25, clock.getDelta());\n  const time = clock.elapsedTime;","const nowMs = performance.now();\n  const dt = Math.min(0.25, (nowMs - lastFrameTime) / 1000);\n  lastFrameTime = nowMs;\n  const time = nowMs / 1000;")
s=s.replace("""      possessionFigure.position.set(h.x + f.x * 1.1, movement.position.y, h.z + f.z * 1.1);
      possessionFigure.lookAt(h.x, possessionFigure.position.y, h.z);
      possessionFigure.visible = true;""","""      possessionFigure.scale.setScalar(1.15);
      possessionFigure.visible = true;""")
s=s.replace("""    if (t > 3.2 && !gore) {""","""    if (possessionFigure.visible) {
      const h = game.headPosition();
      const f = game.headForward();
      const dist = Math.max(0.75, 1.6 - t * 0.15);
      possessionFigure.position.set(h.x + f.x * dist, movement.position.y, h.z + f.z * dist);
      possessionFigure.lookAt(h.x, possessionFigure.position.y, h.z);
    }
    if (t > 3.2 && !gore) {""")
open(p,'w').write(s)

p='src/rooms.js'
s=open(p).read()
s=s.replace("""  cupboard.position.set(-1.57, G + 1.45, -5.75);
  cupDoor.position.set(0, 0, 0.19);""","""  cupboard.position.set(-2.0, G + 1.45, -5.55);
  cupDoor.position.set(0, 0, 0.0);""")
open(p,'w').write(s)

p='index.html'
s=open(p).read()
s=s.replace("<title>The House</title>","<title>The House</title>\n  <link rel=\"icon\" href=\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' fill='%23120a0a'/><rect x='4' y='6' width='8' height='7' fill='%235a1a1a'/><path d='M3 7 L8 2 L13 7 Z' fill='%233a1010'/></svg>\" />")
open(p,'w').write(s)
print("done")
