"use strict";

const parameters = new URLSearchParams(window.location.search);
const nameHeading = document.querySelector("#molecule-name");
const englishName = document.querySelector("#molecule-english");
const statusNote = document.querySelector("#detail-status");
const facts = document.querySelector("#detail-facts");
const source = document.querySelector("#detail-source");
const structureTabs = [...document.querySelectorAll(".detail-view-tabs [role=tab]")];
const lewisSurface = document.querySelector("#lewis-surface");
const lewisToggle = document.querySelector("[data-lewis-2d-electrons]");
const lab = window.MoleculeLab.mount(
  document.querySelector("#molecule-lab"), lewisSurface,
  (data, selection, mode) => threeView.setSelection(data, selection, mode),
);
const threeView = window.MoleculeView.mount(document.querySelector("[data-molecule-viewer]"), lab.pick);
const unavailable = "暂无记录";
let threeRecord;

function updateLewisDisplay() {
  lewisSurface.classList.toggle("hide-lone-pairs", !lewisToggle.checked);
}

lewisToggle.addEventListener("change", updateLewisDisplay);
updateLewisDisplay();

function loadAnalysis() {
  void lab.load(threeRecord, threeView.getConformer);
}

function selectStructureTab(target) {
  structureTabs.forEach((tab) => {
    const selected = tab === target;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
  });

  if (target.id === "detail-tab-3d") void threeView.show(threeRecord);
  else threeView.pause();
}

structureTabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectStructureTab(tab));
  tab.addEventListener("keydown", (event) => {
    const targets = {
      ArrowLeft: (index + structureTabs.length - 1) % structureTabs.length,
      ArrowRight: (index + 1) % structureTabs.length,
      Home: 0,
      End: structureTabs.length - 1,
    };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    const target = structureTabs[targets[event.key]];
    selectStructureTab(target);
    target.focus();
  });
});

function isCid(value) {
  return /^[1-9]\d{0,11}$/.test(String(value));
}

function cachedCandidate(candidateId) {
  const match = /^([a-z0-9]{1,32})-([0-9]{1,2})$/.exec(candidateId || "");
  if (!match) return null;
  const [, searchId, index] = match;
  try {
    const search = JSON.parse(sessionStorage.getItem("molecule-search:last-search"));
    const candidate = search?.id === searchId ? search.data?.candidates?.[Number(index)] : null;
    return typeof candidate?.name === "string" && candidate.name ? candidate : null;
  } catch {
    return null;
  }
}

function showError(message) {
  document.querySelector("#detail-workspace").hidden = true;
  document.querySelector("#detail-error-message").textContent = message;
  document.querySelector("#detail-error").hidden = false;
}

function setStatus(message) {
  statusNote.textContent = message;
  statusNote.hidden = !message;
}

function showName(name, displayEnglish = "") {
  nameHeading.textContent = name;
  document.title = `${name} · 分子探索`;
  englishName.textContent = displayEnglish;
  englishName.hidden = !displayEnglish || name.toLowerCase() === displayEnglish.toLowerCase();
}

function showMatch(candidate) {
  if (!candidate) return;
  if (window.MoleculeSearchDemo) document.querySelector("#match-title").textContent = "示例匹配说明";
  const reason = document.querySelector("#detail-reason");
  const caveat = document.querySelector("#detail-caveat");
  reason.textContent = candidate.reason || "";
  caveat.textContent = candidate.caveat || "";
  reason.hidden = !reason.textContent;
  caveat.hidden = !caveat.textContent;
  document.querySelector("#detail-match").hidden = reason.hidden && caveat.hidden;
}

function withUnit(value, unit) {
  return value === null || value === undefined || value === "" ? null : `${value} ${unit}`;
}

function showProperties(record, missing = unavailable) {
  const weight = Number(record.molecular_weight);
  const values = {
    formula: record.formula,
    mass: Number.isFinite(weight) && weight > 0 ? `${record.molecular_weight} g/mol` : "",
    cid: record.cid,
    iupac: record.iupac_name,
    smiles: record.smiles,
    inchikey: record.inchikey,
    "exact-mass": withUnit(record.exact_mass, "Da"),
    xlogp: record.xlogp,
    tpsa: withUnit(record.tpsa, "Å²"),
    "h-bond-donors": record.h_bond_donors,
    "h-bond-acceptors": record.h_bond_acceptors,
    "rotatable-bonds": record.rotatable_bonds,
    "heavy-atoms": record.heavy_atoms,
    "formal-charge": record.formal_charge > 0 ? `+${record.formal_charge}` : record.formal_charge,
    stereocenters: record.defined_atom_stereocenters,
  };
  for (const [field, value] of Object.entries(values)) {
    document.querySelector(`#detail-${field}`).textContent = value === "" ? missing : value ?? missing;
  }
  facts.hidden = false;
  source.href = `https://pubchem.ncbi.nlm.nih.gov/compound/${record.cid}`;

  threeRecord.smiles = record.smiles || "";
  loadAnalysis();
}

async function loadDetails(cid) {
  const demoRecord = window.MoleculeSearchDemo?.details?.[cid];
  if (String(demoRecord?.cid) === cid) return demoRecord;

  const response = await fetch(`/api/molecule-search/details/${cid}`, { headers: { Accept: "application/json" } }).catch(() => null);
  if (!response) throw new Error("无法连接分子详情服务，请稍后重试。");
  const data = await response.json().catch(() => null);
  if (!response.ok || String(data?.cid) !== cid) {
    throw new Error(data?.error || "暂时无法读取 PubChem 详情，请稍后重试。");
  }
  return data;
}

async function openDetails() {
  let candidate = cachedCandidate(parameters.get("candidate"));
  const requestedCid = parameters.get("cid");
  if (requestedCid !== null && !isCid(requestedCid)) {
    showError("分子编号无效。请返回搜索结果重新选择分子。");
    return;
  }
  if (requestedCid !== null && String(candidate?.pubchem?.cid) !== requestedCid) candidate = null;
  const cachedRecord = isCid(candidate?.pubchem?.cid) ? candidate.pubchem : null;
  const cid = requestedCid || (cachedRecord ? String(cachedRecord.cid) : null);

  if (!candidate && !cid) {
    showError("请从分子搜索结果中选择一个候选。");
    return;
  }

  document.querySelector("#detail-workspace").hidden = false;
  showName(candidate?.name || `PubChem CID ${cid}`, candidate?.lookup_name);
  showMatch(candidate);

  if (!cid) {
    loadAnalysis();
    setStatus("PubChem 暂未确认该候选。");
    return;
  }

  threeRecord = { cid, name: nameHeading.textContent, smiles: cachedRecord?.smiles };
  if (parameters.get("view") === "3d") selectStructureTab(document.querySelector("#detail-tab-3d"));
  loadAnalysis();

  setStatus("正在读取 PubChem 详细属性…");
  if (cachedRecord) showProperties(cachedRecord, "查询中…");
  try {
    const record = await loadDetails(cid);
    showName(candidate?.name || record.title || `PubChem CID ${cid}`, candidate?.lookup_name || record.title);
    threeRecord.name = nameHeading.textContent;
    showProperties({
      ...record,
      formula: record.formula || cachedRecord?.formula,
      smiles: record.smiles || cachedRecord?.smiles,
    });
    setStatus("");
  } catch (error) {
    if (cachedRecord) {
      showProperties(cachedRecord, "未获取");
      setStatus("暂时无法读取 PubChem 的补充属性，仍可查阅搜索时获取的资料。");
    } else {
      showError(error.message || "暂时无法读取 PubChem 详情，请稍后重试。");
    }
  }
}

void openDetails();
