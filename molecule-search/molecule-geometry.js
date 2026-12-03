(function () {
  "use strict";

  // Vector measurements and electron-pair positioning adapted from Valence (MIT).
  const valenceElectrons = {
    H: 1, B: 3, C: 4, N: 5, O: 6, F: 7, Si: 4, P: 5, S: 6, Cl: 7, Se: 6, Br: 7, I: 7,
  };
  const tau = Math.PI * 2;
  const degrees = 180 / Math.PI;
  const turn = (angle) => ((angle % tau) + tau) % tau;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const add = (a, b) => a.map((value, i) => value + b[i]);
  const scale = (vector, factor) => vector.map((value) => value * factor);
  const unit = (vector) => {
    const length = Math.hypot(...vector);
    return length > 1e-8 ? scale(vector, 1 / length) : null;
  };
  const across = (vector, axis) => sub(vector, scale(axis, dot(vector, axis)));
  const polar = ([x, y], angle, radius) => [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  const tetrahedral = Math.acos(-1 / 3);
  const standardAxes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

  function perpendicularTo(axis) {
    const sizes = axis.map(Math.abs);
    return unit(cross(axis, standardAxes[sizes.indexOf(Math.min(...sizes))]));
  }

  function around(axis, side, polarAngle, azimuth) {
    const radial = add(scale(side, Math.cos(azimuth)), scale(cross(axis, side), Math.sin(azimuth)));
    return add(scale(axis, Math.cos(polarAngle)), scale(radial, Math.sin(polarAngle)));
  }

  function planeNormal(bonds) {
    const normals = bonds.slice(1).map((bond) => cross(bonds[0], bond));
    return unit(normals.find((normal) => Math.hypot(...normal) > 0.5) ?? normals[0]);
  }

  function terminalSide(data, index, neighbor, axis) {
    const adjacent = data.atoms[neighbor];
    const others = adjacent.neighbors.filter((candidate) => candidate !== index);
    const leaning = others.map((candidate) => data.atoms[candidate].position).filter(Boolean)
      .map((point) => unit(sub(point, adjacent.position))).filter(Boolean)
      .map((vector) => across(vector, axis)).find((vector) => Math.hypot(...vector) > 0.1);
    if (leaning) return unit(leaning);
    const side = perpendicularTo(axis);
    const partner = others[0];
    const terminalDouble = (atom) => data.atoms[atom].neighbors.length === 1 &&
      data.bonds.some((bond) => bond.order === 2 && (bond.first === atom || bond.second === atom));
    const crossed = others.length === 1 && partner < index && terminalDouble(index) && terminalDouble(partner);
    return crossed ? unit(cross(axis, side)) : side;
  }

  // VSEPR positions adapted from Valence's lonePairDirections. Unsupported
  // geometries are left without 3D markers while retaining their Lewis notation.
  function lonePairDirections(data, index) {
    const { pairs, element, position, neighbors } = data.atoms[index];
    if (!pairs || !position || !neighbors.length) return [];
    const bonds = neighbors.map((neighbor) => {
      const target = data.atoms[neighbor].position;
      return target && unit(sub(target, position));
    });
    if (bonds.some((bond) => !bond)) return [];
    const domains = bonds.length + pairs;
    const away = () => unit(scale(bonds.reduce(add), -1));
    if (bonds.length === 1) {
      const [axis] = bonds;
      if (pairs === 1) return [scale(axis, -1)];
      const side = terminalSide(data, index, neighbors[0], axis);
      if (pairs === 2) return [0, Math.PI].map((azimuth) => around(axis, side, tau / 3, azimuth));
      if (pairs === 3) return [1, 3, 5].map((step) => around(axis, side, tetrahedral, step * Math.PI / 3));
    }
    if (pairs === 1 && domains >= 3 && domains <= 5) {
      const amide = element === "N" && bonds.length === 3 && neighbors.some((neighbor) =>
        data.atoms[neighbor].element === "C" && data.bonds.some((bond) => {
          const partner = bond.first === neighbor ? bond.second : bond.second === neighbor ? bond.first : -1;
          return bond.order === 2 && data.atoms[partner]?.element === "O";
        }));
      const direction = amide ? planeNormal(bonds) : away();
      return direction ? [direction] : [];
    }
    if (pairs === 2 && bonds.length === 2) {
      const normal = planeNormal(bonds), bisector = away();
      if (!normal || !bisector) return [];
      return [1, -1].map((sign) => add(scale(bisector, Math.cos(tetrahedral / 2)), scale(normal, sign * Math.sin(tetrahedral / 2))));
    }
    if (pairs === 2 && bonds.length === 4) {
      const normal = planeNormal(bonds);
      return normal ? [normal, scale(normal, -1)] : [];
    }
    if (domains === 5 && (pairs === 2 || pairs === 3)) {
      const pairsOfBonds = bonds.flatMap((bond, i) => bonds.slice(i + 1).map((other) => [bond, other]));
      const [first, second] = pairsOfBonds.reduce((widest, pair) => dot(...pair) < dot(...widest) ? pair : widest);
      const axis = unit(sub(first, second));
      if (!axis) return [];
      const equatorial = bonds.find((bond) => bond !== first && bond !== second);
      const side = equatorial ? unit(across(equatorial, axis)) : perpendicularTo(axis);
      if (!side) return [];
      return (pairs === 2 ? [1, 2] : [0, 1, 2]).map((step) => around(axis, side, Math.PI / 2, step * tau / 3));
    }
    return [];
  }

  function lonePairDots(position, direction, reach) {
    const center = add(position, scale(direction, reach));
    const acrossPair = scale(perpendicularTo(direction), 0.11);
    return [add(center, acrossPair), sub(center, acrossPair)];
  }

  function measure(points) {
    if (points.length < 2 || points.length > 4 || points.some((point) => !point || !point.every(Number.isFinite))) return null;
    const [a, b, c, d] = points;
    const first = sub(b, a);
    const firstLength = Math.hypot(...first);
    if (points.length === 2) return firstLength;
    const middle = sub(c, b);
    const middleLength = Math.hypot(...middle);
    if (!firstLength || !middleLength) return null;
    const near = cross(first, middle);
    if (points.length === 3) return Math.atan2(Math.hypot(...near), -dot(first, middle)) * degrees;
    const last = sub(d, c);
    const far = cross(middle, last);
    if (Math.hypot(...near) < 0.01 * firstLength * middleLength ||
        !Math.hypot(...last) || Math.hypot(...far) < 0.01 * middleLength * Math.hypot(...last)) return null;
    return Math.atan2(middleLength * dot(first, far), dot(near, far)) * degrees;
  }

  // Selection reducer ported from Valence's src/app/explore/selection.ts (MIT).
  const emptySelection = { atoms: [], bond: null };
  const maxSelectedAtoms = 4;

  function selectionReducer(state, { type, index }) {
    switch (type) {
      case "toggleAtom": {
        const atoms = state.atoms.includes(index)
          ? state.atoms.filter((atom) => atom !== index)
          : [...state.atoms, index].slice(-maxSelectedAtoms);
        return { atoms, bond: null };
      }
      case "toggleBond":
        return { atoms: [], bond: state.bond === index ? null : index };
      case "clear":
        return emptySelection;
      default:
        return state;
    }
  }

  function gapAngles(occupied, count) {
    const up = -Math.PI / 2;
    if (!occupied.length) return Array.from({ length: count }, (_, index) => up + index * tau / count);
    const between = (a, b) => Math.PI - Math.abs(Math.PI - turn(a - b));
    const sorted = occupied.map(turn).sort((a, b) => a - b);
    const gaps = sorted.map((start, index) => ({
      start, size: sorted.length === 1 ? tau : turn(sorted[(index + 1) % sorted.length] - start), pairs: 0,
    }));
    for (let placed = 0; placed < count; placed += 1) {
      const best = gaps.reduce((a, b) => {
        const share = b.size / (b.pairs + 1) - a.size / (a.pairs + 1);
        if (Math.abs(share) > 0.05) return share > 0 ? b : a;
        if (Math.abs(a.size - b.size) > 0.05) return b.size > a.size ? b : a;
        return between(b.start + b.size / 2, up) < between(a.start + a.size / 2, up) ? b : a;
      });
      best.pairs += 1;
    }
    return gaps.flatMap(({ start, size, pairs }) => (
      Array.from({ length: pairs }, (_, index) => start + size * (index + 1) / (pairs + 1))
    ));
  }

  function analyze(atoms, bonds, source, projected = false) {
    const neighbors = atoms.map(() => []);
    for (const bond of bonds) {
      neighbors[bond.first].push({ index: bond.second, order: bond.order });
      neighbors[bond.second].push({ index: bond.first, order: bond.order });
    }
    return {
      atoms: atoms.map(({ element, point, position, charge, radical }, index) => {
        const order = neighbors[index].reduce((sum, bond) => sum + (bond.order === 4 ? 1.5 : bond.order), 0);
        const pairs = (valenceElectrons[element] - charge - radical - order) / 2;
        return {
          element, point, position, charge, radical, label: `${element}${index + 1}`,
          pairs: Number.isInteger(pairs) && pairs >= 0 && pairs <= 4 ? pairs : null,
          neighbors: neighbors[index].map((neighbor) => neighbor.index),
        };
      }),
      bonds, source, projected,
    };
  }

  // Choose a view that keeps projected atoms apart while preserving the SDF's
  // original atom indices and coordinates for measurements and 3D picking.
  function project(positions, bonds) {
    const vectors = bonds.map(({ first, second }) => unit(sub(positions[second], positions[first]))).filter(Boolean);
    const first = vectors[0];
    const nonparallel = first && vectors.find((vector) => Math.abs(dot(first, vector)) < 0.8);
    const normals = [
      nonparallel && unit(cross(first, nonparallel)), ...standardAxes,
      ...[[1, 1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, -1]].map(unit),
    ].filter(Boolean);
    const pairs = bonds.map(({ first, second }) => [first, second]);
    if (positions.length <= 80) {
      for (let i = 0; i < positions.length; i += 1) {
        for (let j = i + 1; j < positions.length; j += 1) pairs.push([i, j]);
      }
    }
    let bestPoints;
    let bestClearance = -1;
    for (const normal of normals) {
      const x = perpendicularTo(normal);
      const y = cross(normal, x);
      const points = positions.map((position) => [54 * dot(position, x), -54 * dot(position, y)]);
      const clearance = pairs.reduce((min, [i, j]) => {
        const [ax, ay] = points[i], [bx, by] = points[j];
        return Math.min(min, Math.hypot(ax - bx, ay - by));
      }, Infinity);
      if (clearance > bestClearance) {
        bestClearance = clearance;
        bestPoints = points;
      }
    }
    return bestPoints;
  }

  function prepareSdf(sdf, conformerSource = null) {
    const { atoms, bonds } = window.MoleculeCore.parseSdf(sdf);
    if (!atoms.length) throw new Error("结构中没有可显示的原子。");
    const validBonds = bonds.filter(({ first, second }) => atoms[first] && atoms[second]);
    const positions = atoms.map(({ x, y, z }) => [x, y, z]);
    const points = conformerSource
      ? project(positions, validBonds)
      : atoms.map(({ x, y }) => [x * 54, -y * 54]);
    const data = analyze(
      atoms.map((atom, index) => ({
        ...atom, point: points[index], position: conformerSource ? positions[index] : null,
      })),
      validBonds.map((bond) => ({ ...bond, aromatic: bond.order === 4 })),
      conformerSource,
      Boolean(conformerSource),
    );
    // A 2D structure can omit hydrogens. Avoid inferring lone pairs from its
    // incomplete valences if RDKit could not construct the full graph.
    if (!conformerSource) data.atoms.forEach((atom) => { atom.pairs = null; });
    return data;
  }

  function prepare(rdkit, input, conformer = null) {
    const molecule = rdkit.get_mol(input, JSON.stringify({ removeHs: false }));
    if (!molecule) throw new Error("无法解析分子结构。");
    try {
      const parseSdf = window.MoleculeCore.parseSdf;
      const spatial = conformer && parseSdf(molecule.get_molblock()).atoms;
      if (!molecule.add_hs_in_place() || !molecule.set_new_coords()) throw new Error("无法生成路易斯图坐标。");
      const { atoms, bonds } = parseSdf(molecule.get_molblock());
      if (!atoms.length) throw new Error("结构中没有可显示的原子。");
      const encoded = JSON.parse(molecule.get_json()).molecules[0];
      const aromatic = new Set(encoded.extensions?.find(({ name }) => name === "rdkitRepresentation")?.aromaticBonds ?? []);
      const aligned = spatial?.every((atom, index) => atoms[index]?.element === atom.element);
      return analyze(
        atoms.map(({ element, x, y }, index) => {
          const props = encoded.atoms[index];
          const position = aligned && spatial[index];
          return {
            element, point: [x * 54, -y * 54], charge: props.chg ?? 0, radical: props.nRad ?? 0,
            position: position ? [position.x, position.y, position.z] : null,
          };
        }),
        bonds.map((bond, index) => ({ ...bond, aromatic: aromatic.has(index) })),
        aligned ? conformer.source : null,
      );
    } finally {
      molecule.delete();
    }
  }

  window.MoleculeGeometry = { prepare, prepareSdf, measure, selectionReducer, emptySelection, gapAngles, polar, lonePairDirections, lonePairDots };
})();
