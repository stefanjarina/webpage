/*
 * Draws the pipework: the rack in the hero, the bundle feeding the skills, and the career lanes.
 *
 * Nothing here holds content. Every position is measured from the page:
 *   .rack [data-lane]    where a pipe starts
 *   .line[data-lane]    a skill section and the pipe that feeds it
 *   .role[data-lanes]   a job and the pipes that are full during it
 * Sizes come from the custom properties in style.css. To add a job, add the HTML.
 *
 * Lanes, left to right: 0 leadership, 1 systems, 2 AI, 3 development, 4 platform, 5 CI/CD.
 */
(() => {
	"use strict";

	const LANES = 6;
	const SYSTEMS = 1; // the oldest pipe: it runs on into the closing sections
	const MARKERS = ["Leadership", "Systems and data", "AI tooling", "Development", "Platform", "CI/CD"];

	const svg = document.getElementById("pipes");
	const still = matchMedia("(prefers-reduced-motion: reduce)");
	const NS = "http://www.w3.org/2000/svg";
	const $ = (sel, root = document) => [...root.querySelectorAll(sel)];

	let lanes = [];
	let frame = 0;
	let last = 0;
	let traced = null;
	let sweepEnd = 0;

	const el = (name, attrs, parent) => {
		const node = document.createElementNS(NS, name);
		for (const key in attrs) node.setAttribute(key, attrs[key]);
		parent?.append(node);
		return node;
	};

	const lengthOf = (pts) =>
		pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

	/** Polyline to path data, with every corner bent to radius r. */
	function bend(pts, r) {
		let d = `M${pts[0]}`;
		for (let i = 1; i < pts.length - 1; i++) {
			const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
			const ab = Math.hypot(a[0] - b[0], a[1] - b[1]);
			const bc = Math.hypot(c[0] - b[0], c[1] - b[1]);
			const cut = Math.min(r, ab / 2, bc / 2);
			if (!cut) continue;
			const toward = (p, len, t) => [b[0] + ((p[0] - b[0]) / len) * cut * t, b[1] + ((p[1] - b[1]) / len) * cut * t];
			d += `L${toward(a, ab, 1)}C${toward(a, ab, 0.45)} ${toward(c, bc, 0.45)} ${toward(c, bc, 1)}`;
		}
		return d + `L${pts.at(-1)}`;
	}

	/** One discipline. `front` is how far the colour has travelled along it, in px. */
	class Lane {
		constructor(index) {
			this.group = el("g", { class: `lane lane-${index}` }, svg);
			this.dry = el("g", {}, this.group);
			this.wet = el("g", { class: "wet" }, this.group);
			this.fittings = el("g", {}, this.group);
			this.fills = [];
			this.switches = [];
			this.front = 0;
		}

		pipe(pts, width, start, { dry = true, wet = true } = {}) {
			const d = bend(pts, Math.min(18, width * 2.2));
			const len = lengthOf(pts);
			if (dry) {
				el("path", { d, class: "dry-edge", "stroke-width": width }, this.dry);
				el("path", { d, class: "dry-bore", "stroke-width": width - 2 }, this.dry);
			}
			if (wet) {
				// Concentric strokes, dark edge to bright centre, read as a metal tube from any direction.
				const paths = [["edge", width], ["body", width * 0.72], ["shine", width * 0.22]].map(([name, w]) =>
					el("path", {
						d, class: name, "stroke-width": w, pathLength: len,
						"stroke-dasharray": `${len} ${len + 60}`, "stroke-dashoffset": len + 30,
					}, this.wet));
				this.fills.push({ paths, start, len, shown: 0 });
			}
			return start + len;
		}

		/** Flange across the pipe at (x, y), coloured once the front passes `at`. */
		joint(x, y, width, at, across = true) {
			const long = width + 6;
			const short = 3;
			const [w, h] = across ? [long, short] : [short, long];
			const node = el("rect", { x: x - w / 2, y: y - h / 2, width: w, height: h, class: "joint" }, this.fittings);
			this.switches.push({ node, at });
		}

		/** Valve as drawn on a process diagram: two triangles meeting at the seat. */
		valve(x, y, width) {
			const w = width * 0.9 + 2;
			const h = width * 1.1 + 2;
			el("path", { class: "valve", d: `M${x - w} ${y - h}H${x + w}L${x - w} ${y + h}H${x + w}Z` }, this.fittings);
		}

		marker(x, y, text, at) {
			const node = el("text", { class: "marker", transform: `translate(${x} ${y}) rotate(90)`, "dominant-baseline": "central" }, this.fittings);
			node.textContent = text;
			this.switches.push({ node, at });
		}

		paint() {
			for (const fill of this.fills) {
				const shown = Math.max(0, Math.min(fill.len, this.front - fill.start));
				if (shown === fill.shown) continue;
				fill.shown = shown;
				for (const p of fill.paths) p.setAttribute("stroke-dashoffset", fill.len - shown);
			}
			for (const s of this.switches) if (!s.on && this.front >= s.at) {
				s.on = true;
				s.node.classList.add("on");
			}
		}

		/** How far the colour should reach for page position y. The trunk never climbs. */
		reach(y) {
			let total = this.trunkStart;
			const pts = this.trunk;
			for (let i = 1; i < pts.length; i++) {
				if (pts[i][1] > y) return total + Math.max(0, y - pts[i - 1][1]);
				total += lengthOf([pts[i - 1], pts[i]]);
			}
			return Infinity;
		}
	}

	function build() {
		const progress = lanes.map((lane) => lane.front);
		svg.replaceChildren();

		const css = getComputedStyle(document.documentElement);
		const px = (name) => parseFloat(css.getPropertyValue(name));
		const [pipe, pitch, careerPitch] = ["--pipe", "--pitch", "--career-pitch"].map(px);
		const gutter = parseFloat(getComputedStyle(document.querySelector(".hero")).paddingLeft);
		const box = (node) => {
			const r = node.getBoundingClientRect();
			return { left: r.left + scrollX, right: r.right + scrollX, top: r.top + scrollY, bottom: r.bottom + scrollY, width: r.width, height: r.height };
		};

		const spread = careerPitch > pitch;
		const page = document.documentElement.clientWidth;
		const height = document.body.offsetHeight;
		svg.setAttribute("width", page);
		svg.setAttribute("height", height);
		svg.setAttribute("viewBox", `0 0 ${page} ${height}`);

		const leftX = (l) => gutter + pitch * (l + 0.5);
		const rightX = (l) => page - gutter - pitch * (LANES - l - 0.5);
		const careerX = (l) => page - gutter - pitch / 2 - careerPitch * (LANES - 1 - l);

		const career = box(document.querySelector(".career"));
		const roles = $(".role").map((node) => ({ ...box(node), lanes: node.dataset.lanes.split(" ").map(Number) }));
		const rack = box(document.querySelector(".rack"));
		sweepEnd = rack.bottom + pitch * (LANES + 2);
		const tank = box(document.querySelector(".reservoir"));

		lanes = Array.from({ length: LANES }, (_, l) => {
			const lane = new Lane(l);

			// Trunk: from its label to the right edge, back under the hero into the left bundle, across its skill line, into the right bundle, out to the career lanes.
			const label = box(document.querySelector(`.rack [data-lane="${l}"]`));
			const [startX, startY] = [label.right, label.top + label.height / 2];
			const sweepY = rack.bottom + pitch * (l + 1.5);
			const at = 0;
			const run = box(document.querySelector(`.line[data-lane="${l}"] .run`));
			const runY = run.top + run.height / 2;
			const fanY = career.top + pitch * (l + 1);
			const x = careerX(l);
			const mine = roles.filter((r) => r.lanes.includes(l));
			const floor = l === SYSTEMS ? tank.top + 4 : mine.at(-1).bottom - 30;
			const first = roles[0].top;

			const trunk = [[startX, startY], [rightX(l), startY], [rightX(l), sweepY], [leftX(l), sweepY], [leftX(l), runY], [rightX(l), runY]];
			if (!spread) trunk.push([x, first]);
			else trunk.push([rightX(l), fanY], [x, fanY], [x, first]);
			lane.trunk = [...trunk, [x, floor]];
			lane.trunkStart = at;
			const atFirst = at + lengthOf(trunk);
			const atY = (y) => atFirst + y - first;

			// Branches to each skill group, behind the trunk.
			const groups = $(`.line[data-lane="${l}"] .outlet`).map(box);
			const branch = Math.max(3, pipe * 0.75);
			const atRun = (bx) => lane.reach(runY - 0.5) + bx - leftX(l);
			const stacked = groups.length > 1 && groups[1].top > groups[0].top + 4;
			if (stacked) {
				const bx = groups[0].left - 24 - pipe / 2;
				const start = atRun(bx);
				groups.forEach((g, i) => {
					const by = g.top + 12;
					const t = start + by - runY;
					lane.pipe([[bx, by], [bx + 14 + pipe / 2, by]], branch, t);
					lane.joint(bx + 14 + pipe / 2, by, branch, t, false);
					if (i === groups.length - 1) lane.pipe([[bx, runY], [bx, by + branch / 2]], branch, start);
				});
			} else {
				for (const g of groups) {
					const bx = g.left + pipe / 2 + 1;
					const end = g.top - 12;
					lane.pipe([[bx, runY], [bx, end]], branch, atRun(bx));
					lane.joint(bx, end, branch, atRun(bx) + end - runY);
				}
			}

			// Career: full where the role lists this lane, empty where it does not, a valve at each change.
			const spans = [];
			roles.forEach((r, i) => {
				if (r.top >= floor) return;
				const full = r.lanes.includes(l);
				const prev = spans.at(-1);
				const bottom = Math.min(floor, roles[i + 1]?.top ?? floor);
				if (prev && prev.full === full) prev.bottom = bottom;
				else spans.push({ full, top: r.top, bottom });
			});
			lane.pipe(lane.trunk, pipe, at, { wet: false });
			spans.forEach((s, i) => {
				if (i === 0) lane.pipe(s.full ? [...trunk, [x, s.bottom]] : trunk, pipe, at, { dry: false });
				else if (s.full) lane.pipe([[x, s.top], [x, s.bottom]], pipe, atY(s.top), { dry: false });
				if (s.full && spread) {
					let next = 0;
					for (const r of roles) {
						if (r.top < Math.max(s.top, next) || r.top + 150 > s.bottom || r.height < 150) continue;
						lane.marker(x + pipe / 2 + 10, r.top + 14, MARKERS[l], atY(Math.min(r.top + 140, s.bottom)));
						next = r.top + 700;
					}
				}
			});

			lane.joint(startX, startY, pipe, at + 1, false);
			// Flanges at each job change; phones have no room for them. Empty stretches stay grey.
			if (spread) roles.forEach((r) => {
				if (r.top < floor) lane.joint(x, r.top, pipe, r.lanes.includes(l) ? atY(r.top) : NaN);
			});
			spans.forEach((s, i) => { if (i > 0 || !s.full) lane.valve(x, s.top, pipe); });
			if (l !== SYSTEMS) lane.joint(x, floor, pipe, atY(floor));

			lane.front = progress[l] ?? 0;
			return lane;
		});

		if (traced !== null) showTrace();
		if (still.matches) for (const lane of lanes) lane.front = Infinity;
		for (const lane of lanes) lane.paint();
		wake();
	}

	/** Colour follows the reader down the page and never drains back. */
	function tick(now) {
		const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
		last = now;
		// Finish the sweep under the hero as soon as it is on screen.
		const y = Math.max(scrollY + innerHeight * 0.86, Math.min(scrollY + innerHeight, sweepEnd));
		let busy = false;
		for (const lane of lanes) {
			const total = lane.trunkStart + lengthOf(lane.trunk);
			const goal = Math.min(total, lane.reach(y));
			if (lane.front >= goal) continue;
			lane.front = Math.min(goal, lane.front + Math.max(1100, (goal - lane.front) * 3.2) * dt);
			lane.paint();
			busy ||= lane.front < goal;
		}
		frame = busy ? requestAnimationFrame(tick) : 0;
	}

	function wake() {
		if (frame || still.matches) return;
		last = performance.now();
		frame = requestAnimationFrame(tick);
	}

	// Trace one discipline through the career list.
	const buttons = $(".trace button");
	function showTrace() {
		if (traced === null) svg.removeAttribute("data-trace");
		else svg.setAttribute("data-trace", traced);
		lanes.forEach((lane, l) => lane.group.classList.toggle("traced", l === traced));
		for (const role of $(".role")) role.classList.toggle("off", traced !== null && !role.dataset.lanes.split(" ").includes(String(traced)));
		for (const b of buttons) b.setAttribute("aria-pressed", String(Number(b.dataset.lane) === traced));
	}
	for (const b of buttons) b.addEventListener("click", () => {
		const lane = Number(b.dataset.lane);
		traced = traced === lane ? null : lane;
		showTrace();
	});

	addEventListener("scroll", wake, { passive: true });
	still.addEventListener("change", build);

	let pending = 0;
	new ResizeObserver(() => {
		cancelAnimationFrame(pending);
		pending = requestAnimationFrame(build);
	}).observe(document.body);
})();
