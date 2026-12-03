(function () {
  "use strict";

  const { prepare, prepareSdf, measure, selectionReducer, emptySelection, gapAngles, polar } = window.MoleculeGeometry;
  const svgNS = "http://www.w3.org/2000/svg";
  const bondNames = { 1: "单键", 2: "双键", 3: "三键" };
  const colors = { O: "#b52525", N: "#234ab7", F: "#287343", Cl: "#287343", S: "#8e6209", P: "#aa4a18" };

  function svgElement(tag, attributes, label) {
    const node = document.createElementNS(svgNS, tag);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    if (label !== undefined) node.textContent = label;
    return node;
  }

  function drawGraph(data, name, pick) {
    const { atoms, bonds } = data;
    const xs = atoms.map(({ point }) => point[0]);
    const ys = atoms.map(({ point }) => point[1]);
    const width = Math.max(260, Math.max(...xs) - Math.min(...xs) + 78);
    const height = Math.max(185, Math.max(...ys) - Math.min(...ys) + 78);
    const viewBox = [(Math.min(...xs) + Math.max(...xs) - width) / 2, (Math.min(...ys) + Math.max(...ys) - height) / 2, width, height];
    const svg = svgElement("svg", { viewBox: viewBox.join(" "), role: "img", "aria-label": `${name}的路易斯结构`, class: "lewis-diagram" });
    if (pick) {
      svg.addEventListener("click", (event) => { if (event.target === svg) pick("clear"); });
    } else {
      svg.append(svgElement("style", {}, `
        .lewis-line { stroke: #594d6d; stroke-width: 2; stroke-linecap: round; }
        .lewis-hit, .lewis-atom-ring { display: none; }
        .lewis-symbol, .lewis-charge { font-family: system-ui, sans-serif; text-anchor: middle; dominant-baseline: central; }
        .lewis-symbol { font-size: 19px; }
        .lewis-charge { font-size: 13px; }
      `));
    }
    const bondMarks = bonds.map(({ first, second, order }, index) => {
      const [x, y] = atoms[first].point;
      const [u, v] = atoms[second].point;
      const length = Math.hypot(u - x, v - y);
      const group = svgElement("g", { "data-lewis-bond": index, class: "lewis-bond" });
      if (!length) return group;
      const dx = (u - x) / length, dy = (v - y) / length;
      const a = Math.min(length / 3, 12 + atoms[first].element.length * 3);
      const b = Math.min(length / 3, 12 + atoms[second].element.length * 3);
      const line = (offset, style) => svgElement("line", {
        x1: x + a * dx - offset * dy, y1: y + a * dy + offset * dx,
        x2: u - b * dx - offset * dy, y2: v - b * dy + offset * dx, class: style,
      });
      const count = order === 4 ? 2 : Math.min(3, Math.max(1, order));
      group.append(line(0, "lewis-hit"));
      for (let i = 0; i < count; i += 1) {
        const mark = line((i - (count - 1) / 2) * 5.5, "lewis-line");
        if (order === 4 && i === 1) mark.setAttribute("stroke-dasharray", "3 3");
        group.append(mark);
      }
      if (pick) group.addEventListener("click", () => pick("bond", index));
      svg.append(group);
      return group;
    });
    const atomMarks = atoms.map((atom, index) => {
      const [cx, cy] = atom.point;
      const group = svgElement("g", { "data-lewis-atom": index, class: "lewis-atom" });
      group.append(svgElement("circle", { cx, cy, r: 15, class: "lewis-atom-ring" }));
      group.append(svgElement("text", { x: cx, y: cy, class: "lewis-symbol", fill: colors[atom.element] || "currentColor" }, atom.element));
      const angles = atom.neighbors.map((neighbor) => {
        const [x, y] = atoms[neighbor].point;
        return Math.atan2(y - cy, x - cx);
      });
      const pairCount = atom.pairs ?? 0;
      const electronAngles = gapAngles(angles, pairCount + atom.radical);
      electronAngles.forEach((angle, i) => {
        const center = polar(atom.point, angle, 20);
        const paired = i < pairCount;
        const dots = paired ? [polar(center, angle + Math.PI / 2, 3.2), polar(center, angle - Math.PI / 2, 3.2)] : [center];
        const className = paired ? "lewis-electron lewis-lone-pair" : "lewis-electron";
        dots.forEach(([x, y]) => group.append(svgElement("circle", { cx: x, cy: y, r: 1.9, class: className })));
      });
      if (atom.charge) {
        const [x, y] = polar(atom.point, gapAngles([...angles, ...electronAngles], 1)[0], 27);
        const magnitude = Math.abs(atom.charge);
        group.append(svgElement("text", { x, y, class: "lewis-charge" }, `${magnitude === 1 ? "" : magnitude}${atom.charge > 0 ? "+" : "−"}`));
      }
      if (pick) group.addEventListener("click", () => pick("atom", index));
      svg.append(group);
      return group;
    });
    return { svg, atomMarks, bondMarks };
  }

  function mount(panel, surface, onChange) {
    const controls = panel.querySelector("[data-lab-controls]");
    const message = panel.querySelector("[data-lab-message]");
    const options = panel.querySelector("[data-lab-options]");
    const result = panel.querySelector("[data-lab-result]");
    const modeButtons = [...panel.querySelectorAll("[data-lab-mode]")];
    let data;
    let graph;
    let pending;
    let mode = "atom";
    let selection = emptySelection;

    function atomName(index) { return data.atoms[index].label; }
    function bondName(bond) { return `${atomName(bond.first)}–${atomName(bond.second)}`; }

    function fillOptions() {
      modeButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.labMode === mode)));
      const names = mode === "atom" ? data.atoms.map((atom) => atom.label) : data.bonds.map(bondName);
      options.replaceChildren(...names.map((name, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.index = index;
        button.textContent = name;
        return button;
      }));
      if (!names.length) options.textContent = "该结构没有可选化学键。";
    }

    function updateResult() {
      const bond = data.bonds[selection.bond];
      const chosen = selection.atoms;
      const spatial = (indices, digits, unit) => {
        const value = measure(indices.map((index) => data.atoms[index].position));
        return value === null ? "该构象无法计算此值" : `${value.toFixed(digits)}${unit === "°" ? "" : " "}${unit}`;
      };
      if (bond) {
        const type = bond.aromatic ? "芳香键" : bondNames[bond.order] || "化学键";
        result.textContent = `${bondName(bond)} · ${type} · 键长 ${spatial([bond.first, bond.second], 3, "Å")}`;
      } else if (chosen.length === 1) {
        const atom = data.atoms[chosen[0]];
        const pairs = atom.pairs === null ? "孤对电子未推导" : `孤对电子 ${atom.pairs} 对`;
        const charge = atom.charge > 0 ? `+${atom.charge}` : atom.charge;
        result.textContent = `${atom.label} · 形式电荷 ${charge} · ${pairs} · 相连原子 ${atom.neighbors.length} 个`;
      } else if (chosen.length) {
        const [title, digits, unit] = { 2: ["距离", 3, "Å"], 3: ["键角", 1, "°"], 4: ["二面角", 1, "°"] }[chosen.length];
        result.textContent = `${chosen.map(atomName).join("–")} · ${title} ${spatial(chosen, digits, unit)}`;
      } else {
        result.textContent = "依次选 2、3、4 个原子，可测距离、键角和二面角。";
      }
    }

    function updateSelection() {
      const atoms = selection.atoms;
      const bond = selection.bond;
      options.querySelectorAll("[data-index]").forEach((button) => {
        const index = Number(button.dataset.index);
        const order = mode === "atom" ? atoms.indexOf(index) + 1 : Number(bond === index);
        button.setAttribute("aria-pressed", String(order > 0));
        button.textContent = mode === "atom" ? `${atomName(index)}${order ? ` · ${order}` : ""}` : bondName(data.bonds[index]);
      });
      graph.atomMarks.forEach((node, index) => node.classList.toggle("is-selected", atoms.includes(index)));
      graph.bondMarks.forEach((node, index) => node.classList.toggle("is-selected", index === bond));
      updateResult();
      onChange(data, selection, mode);
    }

    function pick(kind, index) {
      if (!data) return;
      if (kind !== "clear") {
        if (!(kind === "atom" ? data.atoms[index] : data.bonds[index])) return;
        if (kind !== mode) {
          mode = kind;
          fillOptions();
        }
      }
      const type = { atom: "toggleAtom", bond: "toggleBond", clear: "clear" }[kind];
      selection = selectionReducer(selection, { type, index });
      updateSelection();
    }

    function showMessage(text) {
      message.textContent = text;
      message.hidden = false;
      surface.textContent = text;
    }

    function showAnalysis(prepared, name) {
      graph = drawGraph(prepared, name, pick);
      data = prepared;
      surface.replaceChildren(graph.svg);
      controls.hidden = false;
      const projection = data.projected ? " · 二维投影" : "";
      message.textContent = data.source ? `${data.source}${projection} · 根据三维坐标计算`
        : "已绘制二维结构，空间测量需要三维坐标。";
      fillOptions();
      updateSelection();
    }

    async function load(record, getConformer) {
      if (data) {
        graph.svg.setAttribute("aria-label", `${record.name}的路易斯结构`);
        return;
      }
      if (pending) return;
      if (!record?.cid) {
        showMessage("暂无可分析的分子结构。");
        return;
      }
      pending = true;
      showMessage("正在生成路易斯结构…");
      try {
        let rdkit;
        const toolkit = window.MoleculeSearchDrawing.getRDKit().then((engine) => { rdkit = engine; }, () => {});
        const conformer = await getConformer(record.cid).catch(() => null);
        if (conformer && !rdkit) {
          try { showAnalysis(prepareSdf(conformer.sdf, conformer.source), record.name); } catch { /* Try the standard layout. */ }
        }
        await toolkit;
        let preferred;
        if (rdkit && conformer) {
          try { preferred = prepare(rdkit, conformer.sdf, conformer); } catch { /* Try the verified SMILES or SDF. */ }
        }
        if (!preferred && rdkit && record.smiles && !conformer) {
          try { preferred = prepare(rdkit, record.smiles); } catch { /* Try the PubChem 2D record. */ }
        }
        if (preferred && (!data || (preferred.source && !selection.atoms.length && selection.bond === null))) {
          showAnalysis(preferred, record.name);
        }
        if (data) return;
        const prepared = conformer ? prepareSdf(conformer.sdf, conformer.source)
          : prepareSdf(await window.MoleculeSearchDrawing.getPubChem2d(record.cid));
        showAnalysis(prepared, record.name);
      } catch {
        if (!data) showMessage("暂时无法生成此分子的路易斯结构。");
      } finally {
        pending = false;
      }
    }

    panel.addEventListener("click", (event) => {
      if (!data) return;
      const button = event.target.closest("button");
      if (button?.dataset.labMode && button.dataset.labMode !== mode) {
        mode = button.dataset.labMode;
        fillOptions();
        updateSelection();
      } else if (button?.dataset.index !== undefined) pick(mode, Number(button.dataset.index));
      else if (button?.hasAttribute("data-lab-clear")) pick("clear");
    });

    return { load, pick };
  }

  window.MoleculeLab = { mount, drawGraph };
})();
