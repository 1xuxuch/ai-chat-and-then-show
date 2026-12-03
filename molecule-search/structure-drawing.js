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

  function readSdf(path) {
    return withDeadline(async (signal) => {
      const response = await fetch(path, { signal });
      if (!response.ok) throw new Error("Molecule structure unavailable");
      return response.text();
    }, 8000);
  }

  function getPubChem2d(cid) {
    if (!/^[1-9]\d{0,11}$/.test(String(cid))) return Promise.reject(new Error("Invalid PubChem CID"));
    return readSdf(`/api/pubchem/cid/${cid}/SDF?record_type=2d`);
  }

  async function thumbnail(svg, name, width, height) {
    const image = new Image(width, height);
    image.alt = `${name}的二维结构`;
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await image.decode();
    return image;
  }

  async function drawStructure(surface, smiles, name, width, height, cid) {
    const note = surface.querySelector(".structure-note");
    const preferred = getRDKit().then((rdkit) => thumbnail(
      window.MoleculeViewer2D.drawSmiles(rdkit, smiles, { width, height }), name, width, height,
    ));
    let timer;
    // A warm RDKit module gets the first chance to draw. The SDF request can
    // finish the card independently if the module is still downloading.
    const backup = new Promise((start) => {
      timer = setTimeout(start, 450);
      preferred.catch(() => start());
    }).then(async () => {
      const demoPath = window.MoleculeSearchDemo?.conformers?.[cid];
      const sdf = await (demoPath ? readSdf(demoPath) : getPubChem2d(cid));
      const data = window.MoleculeGeometry.prepareSdf(sdf, demoPath ? "课堂示例" : null);
      const svg = window.MoleculeLab.drawGraph(data, name).svg;
      return thumbnail(new XMLSerializer().serializeToString(svg), name, width, height);
    });
    try {
      note.replaceWith(await Promise.any([preferred, backup]));
    } catch {
      note.textContent = "二维结构暂时无法显示";
    } finally {
      clearTimeout(timer);
    }
  }

  window.MoleculeSearchDrawing = { drawStructure, getRDKit, getPubChem2d };
})();
