(function () {
  "use strict";

  let rdkitReady;

  async function withDeadline(operation, milliseconds) {
    const controller = new AbortController();
    let timer;
    try {
      return await Promise.race([
        operation(controller.signal),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(new Error("Molecule data request timed out"));
          }, milliseconds);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  function getRDKit() {
    rdkitReady ??= withDeadline(async (signal) => {
      const response = await fetch("/RDKit_minimal.wasm", { signal });
      if (!response.ok) throw new Error("RDKit binary unavailable");
      const module = await WebAssembly.compile(await response.arrayBuffer());
      return window.initRDKitModule({
        instantiateWasm(imports, receiveInstance) {
          const instance = new WebAssembly.Instance(module, imports);
          receiveInstance(instance);
          return instance.exports;
        },
      });
    }, 8000);
    return rdkitReady;
  }

  function getPubChem2d(cid) {
    if (!/^[1-9]\d{0,11}$/.test(String(cid))) return Promise.reject(new Error("Invalid PubChem CID"));
    return withDeadline(async (signal) => {
      const response = await fetch(`/api/pubchem/cid/${cid}/SDF?record_type=2d`, { signal });
      if (!response.ok) throw new Error("PubChem 2D structure unavailable");
      return response.text();
    }, 8000);
  }

  async function drawStructure(surface, smiles, name, width, height, cid) {
    const note = surface.querySelector(".structure-note");
    try {
      let svg;
      try {
        const rdkit = await getRDKit();
        svg = window.MoleculeViewer2D.drawSmiles(rdkit, smiles, { width, height });
      } catch {
        const data = window.MoleculeGeometry.prepareSdf(await getPubChem2d(cid));
        svg = new XMLSerializer().serializeToString(window.MoleculeLab.drawGraph(data, name).svg);
      }
      const image = new Image(width, height);
      image.alt = `${name}的二维结构`;
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await image.decode();
      note.replaceWith(image);
    } catch {
      note.textContent = "二维结构暂时无法显示";
    }
  }

  window.MoleculeSearchDrawing = { drawStructure, getRDKit, getPubChem2d };
})();
