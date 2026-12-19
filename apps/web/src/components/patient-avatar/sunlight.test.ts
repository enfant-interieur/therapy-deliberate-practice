import { expect, it, vi } from "vitest";
import { HemisphereLight, LightProbe, Vector3, RepeatWrapping } from "three";
import { environments } from "./locations";
import { lighting, setFill } from "./scenery";
import { canopy, Sunlight } from "./sunlight";

it.each(environments)(
  "matches the original front exposure with directional light from %s",
  (id) => {
    const sky = new HemisphereLight(),
      probe = new LightProbe();
    setFill(id, sky, probe);
    const top = new Vector3().fromArray(sky.color.toArray());
    const bottom = new Vector3().fromArray(sky.groundColor.toArray());
    const luma = new Vector3(0.2126, 0.7152, 0.0722);
    const d = new Vector3(0, 0, 1);
    const fromSet = probe.sh
      .getIrradianceAt(d, new Vector3())
      .multiplyScalar(probe.intensity);
    const flat = top.clone().lerp(bottom, 0.5);
    const total = fromSet.addScaledVector(flat, sky.intensity);
    expect(total.dot(luma)).toBeCloseTo(
      flat.dot(luma) * lighting[id].brightness,
      4,
    );
    const lo = new Vector3(Infinity, Infinity, Infinity),
      hi = new Vector3(-Infinity, -Infinity, -Infinity);
    // Test surface directions that are absent in the seated rest pose too.
    const light = new Vector3();
    for (let j = 0; j < 768; j++) {
      d.setFromSphericalCoords(1, Math.acos(j / 384 - 1), j * 2.39996322973);
      probe.sh.getIrradianceAt(d, light).divideScalar(Math.PI);
      lo.min(light);
      hi.max(light);
    }
    expect(Math.min(...lo.toArray())).toBeGreaterThan(0);
    expect(Math.max(...hi.toArray())).toBeLessThan(2.5);
    expect(hi.distanceTo(lo)).toBeGreaterThan(0.3);
  },
);
it("shares canopy pixels while keeping the live texture and projection local to one canvas", () => {
  const a = new Sunlight(),
    b = new Sunlight();
  const map = a.visibility;
  expect(map.wrapS).toBe(RepeatWrapping);
  expect(map.wrapT).toBe(RepeatWrapping);
  expect(a.visibility).not.toBe(b.visibility);
  expect(map.image.data).toBe(b.visibility.image.data);
  const coverage =
    canopy().reduce((sum, v) => sum + v, 0) / (255 * canopy().length);
  expect(coverage).toBeGreaterThan(0.06);
  expect(coverage).toBeLessThan(0.28);
  const original = a.placement;
  for (const id of environments) {
    a.select(id);
    expect(a.placement).toBe(original);
    expect(a.placement.x > 0).toBe(!["office", "meadow"].includes(id));
    expect(b.placement.x).toBe(0);
  }
  const dispose = vi.fn();
  map.addEventListener("dispose", dispose);
  a.dispose();
  a.dispose();
  b.dispose();
  expect(dispose).toHaveBeenCalledOnce();
});
