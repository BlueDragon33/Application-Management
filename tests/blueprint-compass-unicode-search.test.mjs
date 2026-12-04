import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { filterCompassProjects } from "../app/blueprint-compass-core.mjs";

const read = path => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");
const registry = read("app/project-registry.ts").split("export const legacyProjectSources")[0];
const projects = Array.from(registry.matchAll(/id: "([^"]+)",\s*name: "([^"]+)",\s*repository: "([^"]+)",\s*defaultBranch: "[^"]+",\s*group: "([^"]+)"/g),
  ([, id, name, repository, group]) => Object.freeze({ id, name, repository, group }));
const ids = (rows, query) => filterCompassProjects(rows, query).map(project => project.id);

test("actual registry: NFC and NFD queries find identical Vietnamese labels", () => {
  for (const [label, expected] of [["Hòa nhập Nga", "ru-life"], ["Bơi ếch AI", "boi-ech"], ["Quản trị Ứng dụng", "application-management"]]) {
    assert.deepEqual(ids(projects, label.normalize("NFC")), [expected]);
    assert.deepEqual(ids(projects, label.normalize("NFD")), [expected]);
    assert.deepEqual(ids(projects, "  " + label.toUpperCase().normalize("NFD") + "  "), [expected]);
  }
});

test("stored decomposed labels match composed input without rewriting original data", () => {
  const item = Object.freeze({ id: "nfd", name: "Quản trị Ứng dụng".normalize("NFD"), repository: "BlueDragon33/Test", group: "core" });
  const result = filterCompassProjects([item], "Quản trị Ứng dụng");
  assert.equal(result.length, 1);
  assert.equal(result[0], item);
  assert.equal(result[0].name, item.name);
  assert.notEqual(result[0].name, item.name.normalize("NFC"));
});

test("repository and group queries keep case-insensitive substring semantics", () => {
  assert.deepEqual(ids(projects, "  ru_life  "), ["ru-life"]);
  assert.deepEqual(ids(projects, "APPLICATION-MANAGEMENT"), ["application-management"]);
  assert.deepEqual(ids(projects, "BlueDragon33/BOIECH_AI"), ["boi-ech"]);
  assert.deepEqual(ids(projects, "learning"), projects.filter(p => p.group === "learning").map(p => p.id));
});

test("accent folding is deliberately not introduced without product approval", () => {
  for (const query of ["Hoa nhap Nga", "Boi ech AI", "Quan tri Ung dung"]) assert.deepEqual(ids(projects, query), []);
  const row = { id: "stroke", name: "Đường", repository: "BlueDragon33/Test", group: "core" };
  assert.deepEqual(ids([row], "đường".normalize("NFD")), ["stroke"]);
  assert.deepEqual(ids([row], "duong"), []);
});

test("empty, whitespace and no-match queries preserve order and original project references", () => {
  assert.ok(projects.length > 0);
  assert.deepEqual(ids(projects, "nonexistent-qa-project"), []);
  for (const query of ["", "  "]) {
    const result = filterCompassProjects(projects, query);
    assert.deepEqual(result, projects);
    assert.ok(result.every((item, index) => item === projects[index]));
  }
});

test("Compass shares one result with list and graph; selection/reset wiring remains separate", () => {
  const ui = read("app/tools/blueprint-compass/blueprint-compass.tsx");
  const graph = read("app/tools/blueprint-compass/blueprint-neural-overview.tsx");
  assert.match(ui, /import\s*\{[^}]*\bfilterCompassProjects\b[^}]*\}\s*from\s*"\.\.\/\.\.\/blueprint-compass-core\.mjs";/);
  assert.ok(ui.includes("const visible = useMemo(() => filterCompassProjects(projects, query), [projects, query]);"));
  assert.ok(ui.includes("const matchingProjectIds = query.trim() ? visible.map(project => project.id) : undefined;"));
  assert.ok(ui.includes("visible.map(project => <button"));
  assert.ok(ui.includes("selectedProjectId={selected} onSelectProject={setSelected} matchingProjectIds={matchingProjectIds}"));
  assert.ok(ui.includes("onChange={event=>setQuery(event.target.value)}"));
  assert.ok(graph.includes('matchingProjectIds === undefined ? null : new Set(matchingProjectIds)'));
  assert.ok(graph.includes('aria-pressed={project.id === selectedProjectId}'));
});
