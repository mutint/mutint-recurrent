/* The Recurrent page's count plots: one stacked bar per gene, how many independent mutations
 * it carries and of which kinds.
 *
 * `window.mutintRecurrentCounts.draw(bars, data, options)` returns an <svg>. `bars` is
 * `[{gene, n, segments: {category: {all, inactivating}}}]` in the page's gene order, already
 * counted by recurrent.js; `data` is the page's payload, whose `bar_categories` (stacking
 * order, bottom up, wide group first) and `bar_groups` decide the colors, the widths and the
 * legend. Base substitutions are the narrow bar stacked on top of the wide bar every other
 * kind of mutation makes, as the figure this copies draws them.
 *
 * `options.legend` draws the legend in, under the bars, which a downloaded file wants; on
 * the page the legend is the HTML boxes above the drawing, as in the other views.
 *
 * `options.axis` is `percent` -- every bar 0 to 100% of its own N -- or `count`, one scale of
 * raw counts for every bar. `options.hatch` overlays diagonal lines on the part of each
 * segment breseq predicts inactivates the gene: white lines on a dark fill, black on a light
 * one, so they read on every color.
 *
 * The drawing is plain SVG with its font named on the root, so the same node is what the page
 * shows and, through `serialize`, the file a reader downloads.
 */
(function () {
    "use strict";

    var NS = "http://www.w3.org/2000/svg";
    var FONT = 13, SMALL = 12;
    var PLOT_HEIGHT = 300;
    var WIDE_W = 34, NARROW_W = 20, SLOT = 50;
    var STROKE = "#222";
    var SWATCH = 14;
    var FONT_FAMILY = "Helvetica, Arial, sans-serif";

    var measurer = document.createElement("canvas").getContext("2d");
    function textWidth(text, size, style) {
        measurer.font = (style ? style + " " : "") + (size || FONT) + "px " + FONT_FAMILY;
        return measurer.measureText(text).width;
    }

    function el(name, attrs, text) {
        var node = document.createElementNS(NS, name);
        Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
        if (text !== undefined) { node.textContent = text; }
        return node;
    }

    function fmt(value) { return String(Math.round(value * 100) / 100); }

    /* Whether a fill is light enough that white hatching would vanish on it. */
    function isLight(hex) {
        var h = hex.replace("#", "");
        var r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
        return (0.299 * r + 0.587 * g + 0.114 * b) > 140;
    }

    /* Tick values for a count axis: about five steps of 1, 2 or 5 times a power of ten,
       ending at or above the largest count. */
    function countTicks(max) {
        max = Math.max(1, max);
        var raw = max / 5, power = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
        var step = [1, 2, 5, 10].map(function (m) { return m * power; })
            .filter(function (s) { return s >= raw; })[0];
        step = Math.max(1, step);
        var top = Math.ceil(max / step) * step, ticks = [];
        for (var v = 0; v <= top + step / 2; v += step) { ticks.push(v); }
        return ticks;
    }

    function hatchPatterns(defs) {
        [["mr-hatch-light", "#fff"], ["mr-hatch-dark", "#000"]].forEach(function (pair) {
            var p = el("pattern", { id: pair[0], patternUnits: "userSpaceOnUse", width: 6, height: 6,
                                    patternTransform: "rotate(45)" });
            p.appendChild(el("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: pair[1], "stroke-width": 2 }));
            defs.appendChild(p);
        });
    }
    function hatchFor(color) { return "url(#" + (isLight(color) ? "mr-hatch-dark" : "mr-hatch-light") + ")"; }

    function draw(bars, data, options) {
        options = options || {};
        var percent = options.axis !== "count";
        var categories = data.bar_categories || [];
        var groupOf = {};
        categories.forEach(function (c) { groupOf[c.key] = c.group; });

        var maxN = bars.reduce(function (most, bar) { return Math.max(most, bar.n); }, 0);
        var ticks = percent ? [0, 25, 50, 75, 100] : countTicks(maxN);
        var top = ticks[ticks.length - 1];

        // Gene names run upright under their bars, or turned 45° when any is wider than a slot.
        var nameWidths = bars.map(function (bar) { return textWidth(bar.gene.name, FONT, "italic"); });
        var widestName = nameWidths.reduce(function (a, b) { return Math.max(a, b); }, 0);
        var turned = widestName > SLOT - 6;
        var bottom = turned ? widestName * 0.72 + 22 : 30;

        var tickLabels = ticks.map(function (t) { return percent ? t + "%" : String(t); });
        var tickWidth = tickLabels.reduce(function (most, t) { return Math.max(most, textWidth(t)); }, 0);
        var left = 26 + tickWidth + 14;
        var headTop = 54;                       // the italic N, its rule and the counts
        var plotW = Math.max(1, bars.length) * SLOT;
        var plotX = left, plotY = headTop;

        // The legend: the narrow group first, as the figure lists it, each group top-down
        // (the reverse of stacking), only the categories some shown bar has.
        var present = {};
        bars.forEach(function (bar) {
            Object.keys(bar.segments).forEach(function (k) { if (bar.segments[k].all) { present[k] = true; } });
        });
        var legendGroups = (data.bar_groups || []).map(function (group) {
            return { words: group.words,
                     entries: categories.filter(function (c) { return c.group === group.key && present[c.key]; }).reverse() };
        }).filter(function (g) { return g.entries.length; });
        // The legend, only with `options.legend` (a file): each group a column, side by side
        // under the bars. On the page the legend is the boxes above the drawing instead.
        var columns = !options.legend ? [] : legendGroups.map(function (group) {
            return [{ heading: group.words }].concat(group.entries.map(function (c) { return { category: c }; }));
        });
        if (options.legend && options.hatch) { columns.push([{ hatchKey: true }]); }
        var LINE = 22, GAP = 10, HATCH_WORDS = "Predicted to inactivate the gene";
        function columnWidth(column) {
            return column.reduce(function (most, line) {
                if (line.heading) { return Math.max(most, textWidth(line.heading, FONT + 1, "bold")); }
                var words = line.category ? line.category.words : HATCH_WORDS;
                return Math.max(most, 16 + SWATCH + 8 + textWidth(words, SMALL));
            }, 0);
        }
        var widths = columns.map(columnWidth);
        var plotRight = plotX + plotW;
        var placed = [];   // [column, x, y]
        var below = plotY + PLOT_HEIGHT + bottom + 10, cx = 26, tallest = 0;
        columns.forEach(function (column, i) {
            placed.push([column, cx, below]);
            cx += widths[i] + 30;
            tallest = Math.max(tallest, column.length * LINE);
        });
        var width = Math.ceil(Math.max(plotRight + 12, cx));
        var height = Math.ceil(columns.length ? below + tallest + 10 : plotY + PLOT_HEIGHT + bottom);

        var svg = el("svg", { xmlns: NS, width: width, height: height, viewBox: "0 0 " + width + " " + height,
                              "class": "mr-count-plot", "font-family": options.fontFamily || FONT_FAMILY });
        var defs = el("defs");
        hatchPatterns(defs);
        svg.appendChild(defs);
        svg.appendChild(el("rect", { width: width, height: height, fill: "#fff" }));

        function y(value) { return plotY + PLOT_HEIGHT - (value / top) * PLOT_HEIGHT; }

        // The y axis: ticks, their labels, and the word Mutations turned up its side.
        ticks.forEach(function (t, i) {
            var ty = y(t);
            svg.appendChild(el("line", { x1: plotX - 6, x2: plotX, y1: fmt(ty), y2: fmt(ty), stroke: "#000", "stroke-width": 1.5 }));
            svg.appendChild(el("text", { x: plotX - 9, y: fmt(ty), "font-size": FONT, "text-anchor": "end",
                                         dy: "0.35em", fill: "#000" }, tickLabels[i]));
        });
        var axisWords = percent ? "Mutations" : "Mutations (count)";
        svg.appendChild(el("text", { x: 0, y: 0, "font-size": FONT + 2, "text-anchor": "middle", fill: "#000",
                                     transform: "translate(14," + fmt(plotY + PLOT_HEIGHT / 2) + ") rotate(-90)" }, axisWords));

        // N over the bars: the italic letter, a rule, and each bar's count above it.
        if (bars.length) {
            svg.appendChild(el("text", { x: fmt(plotX + plotW / 2), y: 16, "font-size": FONT + 2, "font-style": "italic",
                                         "text-anchor": "middle", fill: "#000" }, "N"));
            svg.appendChild(el("line", { x1: plotX + 4, x2: plotX + plotW - 4, y1: 24, y2: 24, stroke: "#000", "stroke-width": 1.5 }));
        }

        bars.forEach(function (bar, i) {
            var cx = plotX + i * SLOT + SLOT / 2;
            svg.appendChild(el("text", { x: fmt(cx), y: 42, "font-size": FONT, "text-anchor": "middle", fill: "#000" }, String(bar.n)));
            svg.appendChild(el("line", { x1: fmt(cx), x2: fmt(cx), y1: plotY + PLOT_HEIGHT, y2: plotY + PLOT_HEIGHT + 6,
                                         stroke: "#000", "stroke-width": 1.5 }));
            var label = el("text", { "font-size": FONT, "font-style": "italic", fill: "#000" }, bar.gene.name);
            if (turned) {
                label.setAttribute("text-anchor", "end");
                label.setAttribute("transform", "translate(" + fmt(cx + 4) + "," + (plotY + PLOT_HEIGHT + 16) + ") rotate(-45)");
            } else {
                label.setAttribute("x", fmt(cx));
                label.setAttribute("y", plotY + PLOT_HEIGHT + 22);
                label.setAttribute("text-anchor", "middle");
            }
            svg.appendChild(label);

            var scale = percent ? (bar.n ? 100 / bar.n : 0) : 1;
            var base = 0;
            categories.forEach(function (c) {
                var seg = bar.segments[c.key];
                if (!seg || !seg.all) { return; }
                var w = c.group === "narrow" ? NARROW_W : WIDE_W;
                var x = cx - w / 2;
                var lo = base, hi = base + seg.all * scale;
                base = hi;
                var share = bar.n ? Math.round(1000 * seg.all / bar.n) / 10 : 0;
                var tip = bar.gene.name + ": " + c.words + ", " + seg.all + " of " + bar.n + " (" + share + "%)"
                    + (seg.inactivating ? "; " + seg.inactivating + " predicted to inactivate the gene" : "");
                var g = el("g");
                g.appendChild(el("title", {}, tip));
                g.appendChild(el("rect", { x: fmt(x), y: fmt(y(hi)), width: w, height: fmt(y(lo) - y(hi)),
                                           fill: c.color, stroke: "none" }));
                // The inactivating part sits at the bottom of its segment.
                if (options.hatch && seg.inactivating) {
                    var mid = lo + seg.inactivating * scale;
                    g.appendChild(el("rect", { x: fmt(x), y: fmt(y(mid)), width: w, height: fmt(y(lo) - y(mid)),
                                               fill: hatchFor(c.color), stroke: "none" }));
                    if (seg.inactivating < seg.all) {
                        g.appendChild(el("line", { x1: fmt(x), x2: fmt(x + w), y1: fmt(y(mid)), y2: fmt(y(mid)),
                                                   stroke: STROKE, "stroke-width": 0.75 }));
                    }
                }
                g.appendChild(el("rect", { x: fmt(x), y: fmt(y(hi)), width: w, height: fmt(y(lo) - y(hi)),
                                           fill: "none", stroke: STROKE, "stroke-width": 1 }));
                svg.appendChild(g);
            });
        });

        // The frame over the bars, drawn last so its edges sit on top.
        svg.appendChild(el("rect", { x: plotX, y: plotY, width: plotW, height: PLOT_HEIGHT,
                                     fill: "none", stroke: "#000", "stroke-width": 1.5 }));

        placed.forEach(function (entry) {
            var legendX = entry[1], ly = entry[2];
            entry[0].forEach(function (line) {
                if (line.heading) {
                    svg.appendChild(el("text", { x: legendX, y: fmt(ly + LINE / 2), "font-size": FONT + 1, "font-weight": "bold",
                                                 dy: "0.35em", fill: "#000" }, line.heading));
                } else {
                    var sx = legendX + 16, sy = ly + (LINE - SWATCH) / 2;
                    if (line.category) {
                        svg.appendChild(el("rect", { x: sx, y: fmt(sy), width: SWATCH, height: SWATCH,
                                                     fill: line.category.color, stroke: STROKE, "stroke-width": 1 }));
                    } else {
                        svg.appendChild(el("rect", { x: sx, y: fmt(sy), width: SWATCH, height: SWATCH, fill: "#fff" }));
                        svg.appendChild(el("rect", { x: sx, y: fmt(sy), width: SWATCH, height: SWATCH,
                                                     fill: "url(#mr-hatch-dark)", stroke: STROKE, "stroke-width": 1 }));
                    }
                    svg.appendChild(el("text", { x: sx + SWATCH + 8, y: fmt(ly + LINE / 2), "font-size": SMALL,
                                                 dy: "0.35em", fill: "#000" },
                                       line.category ? line.category.words : HATCH_WORDS));
                }
                ly += LINE;
            });
        });
        return svg;
    }

    window.mutintRecurrentCounts = { draw: draw };
}());
