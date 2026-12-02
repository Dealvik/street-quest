import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { coverageFromPoints } from "./aggregate";
import { buildClearing, EMPTY_CLEARING } from "./clearing";
import { filterTrack } from "./filter";
import { lightMapStyle } from "./mapStyle";
import { puckToFeatures } from "./puck";
import { longMeadowRoam } from "./trace";
import { trailFromPoints } from "./trail";

describe("buildClearing", () => {
  it("returns plain fog when nothing has been walked", () => {
    const clearing = buildClearing([], []);
    assert.equal(clearing, EMPTY_CLEARING);
    const fog = clearing.fog.features[0]!.geometry;
    assert.equal(fog.type, "MultiPolygon");
    assert.equal(clearing.cleared.features.length, 0);
  });

  it("cuts the walked ground out of the fog and keeps one merged shape", () => {
    const kept = filterTrack(longMeadowRoam()).kept;
    const { cells } = coverageFromPoints(kept);
    const segments = trailFromPoints(kept);
    const clearing = buildClearing(cells, segments);

    const fog = clearing.fog.features[0]!.geometry;
    assert.equal(fog.type, "MultiPolygon");
    const world = fog.coordinates[0]!;
    assert.ok(world.length > 1, "the world ring has at least one cleared hole");

    const cleared = clearing.cleared.features[0]!.geometry;
    assert.equal(cleared.type, "MultiPolygon");
    assert.ok(cleared.coordinates.length < cells.length, "neighbouring cells merge into fewer shapes");
    assert.ok(clearing.clearedEdge.features.length === 1);
    assert.equal(clearing.trail.features.length, segments.length);
  });

  it("separates sojourns from passages with radial point markers", () => {
    const kept = filterTrack(longMeadowRoam()).kept;
    const { cells } = coverageFromPoints(kept);
    const clearing = buildClearing(cells, []);
    const sojourns = cells.filter((cell) => cell.kind === "sojourn");
    assert.equal(clearing.sojourn.features.length > 0, sojourns.length > 0);
    assert.equal(clearing.sojournPoints.features.length, sojourns.length);
  });
});

describe("lightMapStyle", () => {
  it("paints land, water and labels in the light palette without mutating the input", () => {
    const base = {
      layers: [
        { id: "background", type: "background", paint: { "background-color": "rgb(0,0,0)" } },
        { id: "water", type: "fill", paint: { "fill-color": "rgb(0,0,0)" } },
        { id: "label_city", type: "symbol", paint: { "text-color": "#000" } },
      ],
    };
    const styled = lightMapStyle(base);
    assert.equal(styled.layers[0]!.paint!["background-color"], "#F8F9FA");
    assert.equal(styled.layers[1]!.paint!["fill-color"], "#8AB4F8");
    assert.equal(styled.layers[2]!.paint!["text-halo-color"], "#FFFFFF");
    assert.equal(base.layers[0]!.paint["background-color"], "rgb(0,0,0)");
  });
});

describe("puckToFeatures", () => {
  it("only draws a cone when a heading is known", () => {
    assert.equal(puckToFeatures({ longitude: -73.97, latitude: 40.66 }).cone.features.length, 0);
    assert.equal(puckToFeatures({ longitude: -73.97, latitude: 40.66, heading: 90 }).cone.features.length, 1);
    assert.equal(puckToFeatures(null).point.features.length, 0);
  });
});
