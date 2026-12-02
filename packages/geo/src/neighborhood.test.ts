import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decorateCell } from "./aggregate";
import { cellFor } from "./h3";
import {
  cellsForNeighborhood,
  clearNeighborhoodCellCache,
  exploreNeighborhood,
  neighborhoodCenter,
  summarizeNeighborhoods,
  type Neighborhood,
} from "./neighborhood";

/** Rough Prospect Park south meadow box (~1 km × 1 km). */
const MEADOW: Neighborhood = {
  id: "test-meadow",
  name: "Long Meadow",
  boundary: {
    type: "Polygon",
    coordinates: [
      [
        [-73.975, 40.655],
        [-73.96, 40.655],
        [-73.96, 40.675],
        [-73.975, 40.675],
        [-73.975, 40.655],
      ],
    ],
  },
  center: [-73.9675, 40.665],
};

describe("neighborhood exploration", () => {
  it("tessellates a neighborhood once and caches the cell set", () => {
    clearNeighborhoodCellCache();
    const first = cellsForNeighborhood(MEADOW);
    const second = cellsForNeighborhood(MEADOW);
    assert.equal(first, second);
    assert.ok(first.size > 1000);
  });

  it("reports a percentage from the intersection of lit cells", () => {
    clearNeighborhoodCellCache();
    const total = cellsForNeighborhood(MEADOW);
    const sample = [...total].slice(0, 25);
    const lit = sample.map((h3Index, index) =>
      decorateCell({
        h3Index,
        resolution: 12,
        durationSeconds: index === 0 ? 200 : 30,
        visitCount: 1,
        pointCount: 2,
        firstSeen: "2026-06-14T14:00:00.000Z",
        lastSeen: "2026-06-14T14:05:00.000Z",
        centroid: [0, 0],
        polygon: [],
      }),
    );
    const exploration = exploreNeighborhood(MEADOW, lit);
    assert.equal(exploration.litCells, 25);
    assert.equal(exploration.totalCells, total.size);
    assert.equal(exploration.sojourns.length, 1);
    assert.equal(exploration.hangs, 1);
    assert.equal(exploration.strides, 24);
    assert.equal(exploration.name, "Long Meadow");
    assert.equal(exploration.percentage, ((25 / total.size) * 100).toFixed(1));
  });

  it("ranks multiple neighborhoods by exploration percent", () => {
    clearNeighborhoodCellCache();
    const other: Neighborhood = {
      ...MEADOW,
      id: "test-empty",
      name: "Empty Hood",
      boundary: {
        type: "Polygon",
        coordinates: [
          [
            [-73.99, 40.68],
            [-73.985, 40.68],
            [-73.985, 40.685],
            [-73.99, 40.685],
            [-73.99, 40.68],
          ],
        ],
      },
    };
    const total = cellsForNeighborhood(MEADOW);
    const lit = [...total].slice(0, 10).map((h3Index) =>
      decorateCell({
        h3Index,
        resolution: 12,
        durationSeconds: 30,
        visitCount: 1,
        pointCount: 1,
        firstSeen: "2026-06-14T14:00:00.000Z",
        lastSeen: "2026-06-14T14:01:00.000Z",
        centroid: [0, 0],
        polygon: [],
      }),
    );
    const ranked = summarizeNeighborhoods([other, MEADOW], lit);
    assert.equal(ranked[0]?.neighborhoodId, "test-meadow");
    assert.equal(ranked[1]?.neighborhoodId, "test-empty");
    assert.equal(ranked[1]?.litCells, 0);
  });

  it("ignores lit cells outside the boundary", () => {
    clearNeighborhoodCellCache();
    const outside = decorateCell({
      h3Index: cellFor(40.7, -74.0),
      resolution: 12,
      durationSeconds: 60,
      visitCount: 1,
      pointCount: 1,
      firstSeen: "2026-06-14T14:00:00.000Z",
      lastSeen: "2026-06-14T14:01:00.000Z",
      centroid: [-74, 40.7],
      polygon: [],
    });
    const exploration = exploreNeighborhood(MEADOW, [outside]);
    assert.equal(exploration.litCells, 0);
    assert.equal(exploration.percentage, "0.0");
  });

  it("finds a center inside the boundary", () => {
    const [longitude, latitude] = neighborhoodCenter(MEADOW.boundary);
    assert.ok(longitude > -73.975 && longitude < -73.96);
    assert.ok(latitude > 40.655 && latitude < 40.675);
  });
});
