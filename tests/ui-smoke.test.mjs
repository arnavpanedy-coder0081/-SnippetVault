import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import crypto from "node:crypto";

test("classic app script starts and primary controls register and respond", async () => {
  const html = await readFile(
    new URL("../index.html", import.meta.url),
    "utf8",
  );
  const source = await readFile(new URL("../app.js", import.meta.url), "utf8");
  assert.doesNotMatch(html, /type=["']module["']/);
  const elements = new Map(
    [...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [
      id,
      new FakeElement(id),
    ]),
  );
  elements.set("theme-label", new FakeElement("theme-label"));
  const sideSections = [
    new FakeElement("section-a"),
    new FakeElement("section-b"),
    new FakeElement("section-c"),
  ];
  const closeButtons = [new FakeElement("cancel"), new FakeElement("close")];
  const documentListeners = {};
  const document = {
    documentElement: { dataset: {} },
    activeElement: { tagName: "BODY" },
    querySelector(selector) {
      if (selector === "#theme-toggle span") return elements.get("theme-label");
      if (selector.startsWith("#")) return elements.get(selector.slice(1));
      if (selector === ".side-section") return sideSections[0];
      throw new Error(`Unexpected selector: ${selector}`);
    },
    querySelectorAll(selector) {
      if (selector === ".side-section") return sideSections;
      if (selector === "[data-close-editor]") return closeButtons;
      return [];
    },
    addEventListener(type, listener) {
      documentListeners[type] = listener;
    },
    createElement: () => new FakeElement("created-link"),
  };
  const storage = new Map();
  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  const context = {
    document,
    localStorage,
    crypto,
    console,
    Date,
    Blob,
    URL: { createObjectURL: () => "blob:backup", revokeObjectURL() {} },
    navigator: { clipboard: { writeText: async () => {} } },
    window: { confirm: () => true, prompt: () => "value" },
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(source, context, { filename: "app.js" });

  for (const id of [
    "add-snippet",
    "open-search",
    "theme-toggle",
    "export-snippets",
    "import-snippets",
    "snippet-form",
    "delete-snippet",
    "sort-select",
  ]) {
    assert.ok(elements.get(id).listeners.size, `${id} should have a listener`);
  }
  elements.get("add-snippet").click();
  assert.equal(
    elements.get("editor-overlay").classList.contains("hidden"),
    false,
  );
  closeButtons[0].click();
  assert.equal(
    elements.get("editor-overlay").classList.contains("hidden"),
    true,
  );
  documentListeners.keydown({
    key: "k",
    ctrlKey: true,
    metaKey: false,
    preventDefault() {},
  });
  assert.equal(
    elements.get("palette-overlay").classList.contains("hidden"),
    false,
  );
  documentListeners.keydown({
    key: "Escape",
    ctrlKey: false,
    metaKey: false,
    preventDefault() {},
  });
  assert.equal(
    elements.get("palette-overlay").classList.contains("hidden"),
    true,
  );
  elements.get("theme-toggle").click();
  assert.equal(document.documentElement.dataset.theme, "light");
});

class FakeElement {
  constructor(id) {
    this.id = id;
    this.listeners = new Map();
    this.dataset = {};
    this.value = "";
    this.textContent = "";
    this.innerHTML = "";
    this.checked = false;
    this.files = [];
    this.attributes = {};
    this.classList = new FakeClassList();
    this.tagName = "DIV";
    this.style = {};
    if (["palette-overlay", "editor-overlay"].includes(id))
      this.classList.add("hidden");
  }
  addEventListener(type, listener) {
    this.listeners.set(type, listener);
  }
  click() {
    this.clickCount = (this.clickCount || 0) + 1;
    this.listeners.get("click")?.({
      currentTarget: this,
      target: this,
      preventDefault() {},
      stopPropagation() {},
    });
  }
  focus() {}
  setAttribute(key, value) {
    this.attributes[key] = value;
  }
  reset() {
    this.value = "";
  }
  querySelectorAll() {
    return [];
  }
  closest() {
    return null;
  }
}

class FakeClassList {
  constructor() {
    this.names = new Set();
  }
  add(name) {
    this.names.add(name);
  }
  remove(name) {
    this.names.delete(name);
  }
  contains(name) {
    return this.names.has(name);
  }
  toggle(name, force) {
    const add = force === undefined ? !this.names.has(name) : force;
    add ? this.names.add(name) : this.names.delete(name);
    return add;
  }
}
