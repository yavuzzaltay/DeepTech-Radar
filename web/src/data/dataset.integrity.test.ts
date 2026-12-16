import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { StartupDatasetRepository } from "@/data/startupDatasetRepository";

const datasetPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public/data/dataset.json");

describe("generated dataset", () => {
  it("passes the zod repository and embedding width", () => {
    const payload: unknown = JSON.parse(readFileSync(datasetPath, "utf8"));
    const dataset = new StartupDatasetRepository(payload).load();
    expect(dataset.startups.length).toBeGreaterThanOrEqual(120);
    expect(dataset.startups.length).toBeLessThanOrEqual(160);
    expect(dataset.startups.every((startup) => startup.embedding.length === 384)).toBe(true);
    expect(new Set(dataset.startups.map((startup) => startup.domain)).size).toBe(dataset.startups.length);
  });
});
