/* The Recurrent page's controls and table.
 *
 * The derivation arrives whole as JSON (`#recurrent-data`); this script decides which
 * mutations count -- a mutation spanning several genes only when the box is ticked -- recounts
 * each gene's populations from the ones that do, filters by the minimum, draws the rows, shows
 * and hides the gene columns, and hands the plots view to recurrent_plot.js. A mutation that
 * does not count is still drawn, in the cells and on the plots of the genes that make the
 * cut, told apart only by its hover text: the reader sees the deletion that took the gene out
 * as well as the hits that put it in the table. A third view, the count plots, is drawn by
 * core's js/count_bars.js from bars this script counts (`countsOf`). The counting is repeated here rather than taken from the server so the
 * checkbox costs no request; the server's counts are what the page would show with it ticked. Four choices are remembered
 * through mutintPreferences: `recurrent.columns` ({hidden, shown}, read the way the matrix
 * reads its own), `recurrent.view`, `recurrent.span_deletions` and `recurrent.min.<experiment>`.
 *
 * The slider and the number box are one value: the slider redraws live on `input`, the box
 * commits on change or Enter, and the box is never rewritten while it has focus.
 */
(function () {
    "use strict";

    function glyphSvg(glyph, shade, title) {
        var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "mr-glyph glyph-" + shade);
        var use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", "#glyph-" + glyph);
        use.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "#glyph-" + glyph);
        svg.appendChild(use);
        if (title) {
            var t = document.createElementNS("http://www.w3.org/2000/svg", "title");
            t.textContent = title;
            svg.insertBefore(t, use);
        }
        return svg;
    }

    var SHADE_WORDS = {
        solid: "predicted to inactivate the gene",
        outline: "no inactivation predicted",
        gray: "in the promoter"
    };

    function strandWord(strand) { return strand === -1 ? "−" : strand === 1 ? "+" : ""; }

    function location(gene) {
        if (gene.start === null || gene.start === undefined) { return ""; }
        return (gene.seq_id || "") + ":" + gene.start.toLocaleString() + "–"
            + gene.end.toLocaleString() + " (" + strandWord(gene.strand) + ")";
    }

    function init(root) {
        var data = window.mutintPreferences.embedded("recurrent-data");
        var experimentId = root.getAttribute("data-experiment-id");
        var fileStem = root.getAttribute("data-file-stem") || "recurrent";
        var prefs = window.mutintPreferences({
            authenticated: root.getAttribute("data-authenticated") === "1",
            url: root.getAttribute("data-preferences-url"),
            embedded: window.mutintPreferences.embedded("recurrent-prefs")
        });
        var slider = root.querySelector("[data-role='min-slider']");
        var box = root.querySelector("[data-role='min-box']");
        var countLine = root.querySelector("[data-role='count']");
        var tbody = root.querySelector("#recurrent-table tbody");
        var table = root.querySelector("#recurrent-table");
        var empty = root.querySelector("[data-role='empty']");
        var tableView = root.querySelector("[data-role='table-view']");
        var plotsView = root.querySelector("[data-role='plots-view']");
        var plots = root.querySelector("[data-role='plots']");
        var countsView = root.querySelector("[data-role='counts-view']");
        var countsBox = root.querySelector("[data-role='counts']");
        var countsEmpty = root.querySelector("[data-role='counts-empty']");
        var maxBox = root.querySelector("[data-role='max-box']");
        var spanBox = root.querySelector("[data-role='span-deletions']");
        var minKey = "recurrent.min." + experimentId;
        var populationOf = {};
        data.samples.forEach(function (sample) { populationOf[String(sample.id)] = sample.population; });

        /* The population names on the flags: hidden (with the bar before them), black,
           colored by the population's own palette (the table's header colors), or by its
           treatment. A population's treatment is the one its samples carry; where they
           disagree, the first sample's in column order. */
        var PALETTE = ["#337ab7", "#b35c00", "#2a8a3e", "#8e44ad", "#c0392b", "#0e8a8a", "#a0762b", "#5d6d7e"];
        var colorSelect = root.querySelector("[data-role='color']");
        var populationPalette = {}, populationTreatment = {}, treatmentIndex = {};
        var treatments = [];
        data.samples.forEach(function (sample) {
            if (!(sample.population in populationPalette)) { populationPalette[sample.population] = sample.palette; }
            if (!(sample.population in populationTreatment)) { populationTreatment[sample.population] = sample.treatment; }
            if (sample.treatment && treatments.indexOf(sample.treatment) < 0) { treatments.push(sample.treatment); }
        });
        treatments.sort().forEach(function (treatment, i) { treatmentIndex[treatment] = i % PALETTE.length; });
        function colorOf(population) {
            if (colorSelect.value === "population") { return PALETTE[populationPalette[population] || 0]; }
            if (colorSelect.value === "treatment") {
                var treatment = populationTreatment[population];
                return treatment ? PALETTE[treatmentIndex[treatment]] : "#9aa1a8";
            }
            return null;
        }
        var colorChoice = prefs.get("recurrent.color", "none");
        colorSelect.value = ["hidden", "none", "population", "treatment"].indexOf(colorChoice) >= 0 ? colorChoice : "none";
        colorSelect.addEventListener("change", function () {
            prefs.set("recurrent.color", colorSelect.value);
            if (view === "plots") { drawPlots(shownGenes()); }
        });

        /* Fit to width draws every gene across the box, and the drawings follow the window
           through their viewBox. Same scale draws them all at one number of pixels per base --
           the widest window fills the box as it is when drawn, and the rest are narrower -- so
           the drawings, and the SVGs downloaded from them, compare lengths. At that scale a
           drawing is its own pixel width, never scaled to the window: one wider than its box
           scrolls in it, and nothing redraws on resize, so narrowing the window afterwards
           gives a scrollbar rather than a different scale. */
        var scaleMode = prefs.get("recurrent.scale", "fit") === "same" ? "same" : "fit";
        Array.prototype.forEach.call(root.querySelectorAll("[data-scale]"), function (button) {
            button.addEventListener("click", function () {
                scaleMode = button.getAttribute("data-scale");
                prefs.set("recurrent.scale", scaleMode);
                showScale();
                drawPlots(shownGenes());
            });
        });
        function showScale() {
            Array.prototype.forEach.call(root.querySelectorAll("[data-scale]"), function (button) {
                button.classList.toggle("active", button.getAttribute("data-scale") === scaleMode);
            });
        }
        showScale();

        /* Export: the table as CSV -- one row per shown gene, the shown columns, then a cell
           per sample naming each mutation with its glyph and shade -- or as a drawing. */
        var GLYPH_WORDS = {}, SHADE_WORDS_SHORT = { solid: "inactivating", outline: "not inactivating", gray: "promoter" };
        Array.prototype.forEach.call(root.querySelectorAll(".mr-legend-box[data-legend='glyph']:first-of-type .mr-legend-entry"), function (entry) {
            var use = entry.querySelector("use");
            var words = entry.textContent.trim();
            // The legend capitalizes its entries; inside a cell the words follow others.
            GLYPH_WORDS[(use.getAttribute("href") || "").replace("#glyph-", "")] = words.charAt(0).toLowerCase() + words.slice(1);
        });
        function shownColumns() {
            var all = [
                { key: "count", title: countTitle(), text: function (g) { return String(g.count); } },
                { key: "gene", title: "Gene", text: function (g) { return g.name; } },
                { key: "locus_tag", title: "Locus tag", text: function (g) { return g.locus_tag || ""; } },
                { key: "location", title: "Gene location", text: location },
                { key: "product", title: "Description", text: function (g) { return g.product || ""; } }
            ];
            return all.filter(function (c) { return !hiddenColumns[c.key]; });
        }
        function csvCell(text) {
            text = String(text === null || text === undefined ? "" : text);
            return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
        }
        function exportCsv() {
            var columns = shownColumns();
            var lines = [columns.map(function (c) { return c.title; })
                         .concat(data.samples.map(function (s) { return s.label; })).map(csvCell).join(",")];
            shownGenes().forEach(function (gene) {
                var row = columns.map(function (c) { return c.text(gene); });
                data.samples.forEach(function (sample) {
                    row.push((gene.cells[String(sample.id)] || []).map(function (id) {
                        var m = data.mutations[String(id)];
                        var shade = m.shades[gene.key] || "outline";
                        return m.label + (m.annotation ? " " + m.annotation : "") + " ["
                            + (GLYPH_WORDS[m.glyph] || m.type) + "; " + SHADE_WORDS_SHORT[shade]
                            + (counts(id) ? "" : "; not counted") + "]";
                    }).join("; "));
                });
                lines.push(row.map(csvCell).join(","));
            });
            window.mutintRecurrentPlot.download("\ufeff" + lines.join("\n") + "\n",
                                                "recurrent_" + fileStem + ".csv", "text/csv;charset=utf-8");
        }
        function tableFileSvg() {
            return window.mutintRecurrentPlot.tableSvg(shownGenes(), data, shownColumns(), function (m, gene) {
                return m.shades[gene.key] || "outline";
            }, headerColor);
        }
        function exportSvg() {
            window.mutintRecurrentPlot.download(tableFileSvg(), "recurrent_" + fileStem + ".svg", "image/svg+xml");
        }
        // PNGs are the SVG files' own text rasterised (core's js/svg_png.js), so they match.
        Array.prototype.forEach.call(root.querySelectorAll("[data-export]"), function (button) {
            button.addEventListener("click", function () {
                var kind = button.getAttribute("data-export");
                if (kind === "csv") { exportCsv(); }
                else if (kind === "png") { window.mutintSvgToPng(tableFileSvg(), "recurrent_" + fileStem + ".png"); }
                else { exportSvg(); }
            });
        });

        /* What the table's sample headers are colored by: population, treatment or nothing,
           one class on the table, remembered as `recurrent.column_color`. The SVG export
           reads the same choice. */
        var columnColor = root.querySelector("[data-role='column-color']");
        var columnChoiceStored = prefs.get("recurrent.column_color", "population");
        columnColor.value = ["population", "treatment", "none"].indexOf(columnChoiceStored) >= 0 ? columnChoiceStored : "population";
        function applyColumnColor() {
            table.classList.remove("color-population", "color-treatment", "color-none");
            table.classList.add("color-" + columnColor.value);
        }
        columnColor.addEventListener("change", function () {
            prefs.set("recurrent.column_color", columnColor.value);
            applyColumnColor();
        });
        applyColumnColor();
        function headerColor(sample) {
            if (columnColor.value === "treatment") {
                return sample.treatment_palette === null || sample.treatment_palette === undefined
                    ? "#9aa1a8" : PALETTE[sample.treatment_palette];
            }
            if (columnColor.value === "none") { return "#4b5158"; }
            return PALETTE[sample.palette % PALETTE.length];
        }

        /* Flanking: how far a plot reaches beyond the gene (and beyond its promoter region on
           the 5' side), 0 to the largest the server sent genes for. Remembered per reader. */
        var flankBox = root.querySelector("[data-role='flank']");
        var flank = data.default_flank;
        var storedFlank = prefs.get("recurrent.flank", null);
        if (typeof storedFlank === "number" && storedFlank >= 0) { flank = Math.min(data.max_flank, Math.round(storedFlank)); }
        flankBox.value = String(flank);
        function commitFlank() {
            var value = parseInt(flankBox.value, 10);
            if (!isFinite(value)) { flankBox.value = String(flank); return; }
            flank = Math.max(0, Math.min(data.max_flank, value));
            flankBox.value = String(flank);
            prefs.set("recurrent.flank", flank);
            if (view === "plots") { drawPlots(shownGenes()); }
        }
        flankBox.addEventListener("change", commitFlank);
        flankBox.addEventListener("keydown", function (event) {
            if (event.key === "Enter") { event.preventDefault(); commitFlank(); flankBox.blur(); }
        });

        spanBox.checked = prefs.get("recurrent.span_deletions", false) === true;
        spanBox.addEventListener("change", function () {
            prefs.set("recurrent.span_deletions", spanBox.checked);
            recount();
            refresh();
        });

        function counts(id) {
            var m = data.mutations[String(id)];
            return !!m && (spanBox.checked || !m.spans_genes);
        }
        var UNCOUNTED_WORDS = "spans several genes; not counted";

        /* What a gene is counted by, its minimum and its sort (`recurrent.count_by`):
           **populations**, the distinct populations any counted mutation of it is in, or
           **mutations**, its independent mutations -- distinct (mutation, population) pairs
           among the counted ones, so two different mutations in one population are two and the
           same mutation in two populations is two, the count plots' N. Both are kept on every
           gene (`pops`, `muts`); `count` is whichever is chosen. */
        var countBySelect = root.querySelector("[data-role='count-by']");
        var countBy = prefs.get("recurrent.count_by", "populations") === "mutations" ? "mutations" : "populations";
        countBySelect.value = countBy;
        function countTitle() { return countBy === "mutations" ? "# Muts" : "# Pops"; }
        function unitWords(n) {
            return countBy === "mutations" ? (n === 1 ? "independent mutation" : "independent mutations")
                : (n === 1 ? "population" : "populations");
        }
        function showCountBy() {
            var th = table.querySelector("thead th[data-key='count']");
            th.textContent = countTitle().replace(" ", "\u00a0");
            th.title = countBy === "mutations"
                ? "Independent mutations in the gene: distinct mutations within each population, the same mutation once per population"
                : "Populations the gene is mutated in";
            maxBox.title = "The most " + unitWords(2) + " any gene has";
        }

        /* Each gene's populations recounted from the mutations that count, and the genes
           re-sorted: the shape the server sent, decided again under the checkbox. The cells
           keep every mutation, counted or not -- a gene that is in the table on the strength
           of its own hits still shows the deletion that crosses it -- and a gene none of
           whose mutations count is left out, having no population to its name. */
        var genes = [];
        var maxCount = 1;
        function recount() {
            genes = [];
            data.genes.forEach(function (gene) {
                var populations = {};
                Object.keys(gene.cells).forEach(function (sampleId) {
                    if (gene.cells[sampleId].some(counts)) { populations[populationOf[sampleId]] = true; }
                });
                var pops = Object.keys(populations).length;
                if (!pops) { return; }
                var muts = countsOf(gene).n;
                genes.push(Object.assign({}, gene, {
                    pops: pops, muts: muts, count: countBy === "mutations" ? muts : pops,
                    populations: Object.keys(populations).sort()
                }));
            });
            genes.sort(function (a, b) {
                return (b.count - a.count) || (b.pops + b.muts - a.pops - a.muts) || String(a.seq_id).localeCompare(String(b.seq_id))
                    || ((a.start || 0) - (b.start || 0)) || a.name.localeCompare(b.name);
            });
            maxCount = Math.max(1, genes.reduce(function (most, g) { return Math.max(most, g.count); }, 0));
            slider.max = String(maxCount);
            box.max = String(maxCount);
            maxBox.value = String(maxCount);
            if (minimum > maxCount) { minimum = maxCount; slider.value = box.value = String(minimum); }
        }
        recount();
        showCountBy();
        countBySelect.addEventListener("change", function () {
            countBy = countBySelect.value === "mutations" ? "mutations" : "populations";
            prefs.set("recurrent.count_by", countBy);
            showCountBy();
            recount();
            refresh();
        });

        /* The count plots: one bar per shown gene, its height the gene's independent
           mutations -- distinct (mutation, population) pairs among the ones that count, so a
           different event counts again and so does the same event in another population,
           while the same event in two samples of one population is one. That is the bar's N, which can exceed the table's # Pops; it is the table's # Muts. Each pair falls into
           its mutation's category, and is inactivating when its shade on this gene is solid.
           The axis is percent of each bar's own N or one scale of raw counts
           (`recurrent.count_axis`), and the inactivating part of each segment may be hatched
           (`recurrent.count_hatch`). */
        function countsOf(gene) {
            var pairs = {};
            Object.keys(gene.cells).forEach(function (sampleId) {
                gene.cells[sampleId].forEach(function (id) {
                    if (counts(id)) { pairs[id + "\u0000" + populationOf[sampleId]] = id; }
                });
            });
            var segments = {}, n = 0;
            Object.keys(pairs).forEach(function (pair) {
                var m = data.mutations[String(pairs[pair])];
                var seg = segments[m.category] || (segments[m.category] = { all: 0, inactivating: 0 });
                seg.all += 1;
                if (m.shades[gene.key] === "solid") { seg.inactivating += 1; }
                n += 1;
            });
            return { gene: gene, label: gene.name, italic: true, n: n, segments: segments };
        }
        var countAxis = prefs.get("recurrent.count_axis", "percent") === "count" ? "count" : "percent";
        function showCountAxis() {
            Array.prototype.forEach.call(root.querySelectorAll("[data-count-axis]"), function (button) {
                button.classList.toggle("active", button.getAttribute("data-count-axis") === countAxis);
            });
        }
        Array.prototype.forEach.call(root.querySelectorAll("[data-count-axis]"), function (button) {
            button.addEventListener("click", function () {
                countAxis = button.getAttribute("data-count-axis");
                prefs.set("recurrent.count_axis", countAxis);
                showCountAxis();
                if (view === "counts") { drawCounts(shownGenes()); }
            });
        });
        showCountAxis();
        var hatchBox = root.querySelector("[data-role='count-hatch']");
        hatchBox.checked = prefs.get("recurrent.count_hatch", false) === true;
        hatchBox.addEventListener("change", function () {
            prefs.set("recurrent.count_hatch", hatchBox.checked);
            showLegends();
            if (view === "counts") { drawCounts(shownGenes()); }
        });
        function showLegends() {
            Array.prototype.forEach.call(root.querySelectorAll(".mr-legend-box"), function (box) {
                var kind = box.getAttribute("data-legend");
                box.hidden = kind === "glyph" ? view === "counts"
                    : kind === "count" ? view !== "counts"
                    : !(view === "counts" && hatchBox.checked);
            });
        }
        /* On the page the legend is the boxes above the drawing; a file has no page around
           it, so its legend is drawn in, under the bars. */
        function countSvg(genes, fontFamily, withLegend) {
            return window.mutintCountBars.draw(genes.map(countsOf), data,
                                               { axis: countAxis, hatch: hatchBox.checked, fontFamily: fontFamily,
                                                 legend: !!withLegend, hatchWords: "Predicted to inactivate the gene" });
        }
        function drawCounts(genes) {
            countsBox.textContent = "";
            if (genes.length) { countsBox.appendChild(countSvg(genes)); }
            countsEmpty.hidden = genes.length > 0;
        }
        /* The CSV: a row per shown gene, N, then each category's count and how many of those
           are predicted to inactivate the gene. */
        function exportCountsCsv() {
            var categories = data.bar_categories.slice().reverse();
            var header = ["Gene", "Locus tag", "Populations", "N"];
            categories.forEach(function (c) { header.push(c.name, c.name + " (inactivating)"); });
            var lines = [header.map(csvCell).join(",")];
            shownGenes().forEach(function (gene) {
                var bar = countsOf(gene);
                var row = [gene.name, gene.locus_tag || "", gene.pops, bar.n];
                categories.forEach(function (c) {
                    var seg = bar.segments[c.key] || { all: 0, inactivating: 0 };
                    row.push(seg.all, seg.inactivating);
                });
                lines.push(row.map(csvCell).join(","));
            });
            window.mutintRecurrentPlot.download("\ufeff" + lines.join("\n") + "\n",
                                                "recurrent_counts_" + fileStem + ".csv", "text/csv;charset=utf-8");
        }
        function countsFileSvg() {
            return window.mutintCountBars.serialize(
                countSvg(shownGenes(), window.mutintCountBars.FILE_FONT_FAMILY, true));
        }
        function exportCountsSvg() {
            window.mutintCountBars.download(countsFileSvg(), "recurrent_counts_" + fileStem + ".svg",
                                            "image/svg+xml");
        }
        Array.prototype.forEach.call(root.querySelectorAll("[data-count-export]"), function (button) {
            button.addEventListener("click", function () {
                var kind = button.getAttribute("data-count-export");
                if (kind === "csv") { exportCountsCsv(); }
                else if (kind === "png") { window.mutintSvgToPng(countsFileSvg(), "recurrent_counts_" + fileStem + ".png"); }
                else { exportCountsSvg(); }
            });
        });

        var minimum = Number(root.getAttribute("data-default-minimum")) || 1;
        var remembered = prefs.get(minKey, null);
        if (typeof remembered === "number" && remembered >= 1) {
            minimum = Math.min(maxCount, Math.round(remembered));
        }
        var view = prefs.get("recurrent.view", "table");
        var plotsTab = root.querySelector("[data-view='plots']");
        function tabDisabled(tab) { return tab.getAttribute("data-disabled") === "1"; }
        if (view === "plots" && tabDisabled(plotsTab)) { view = "table"; }
        if (["table", "plots", "counts"].indexOf(view) < 0) { view = "table"; }

        /* Columns: the menu is mutintSelectList in toggle mode, `active` being shown. */
        var columnDefaults = {};
        var menu = root.querySelector("[data-role='columns']");
        Array.prototype.forEach.call(menu.querySelectorAll("li[data-value]"), function (li) {
            columnDefaults[li.getAttribute("data-value")] = li.classList.contains("active");
        });
        var hiddenColumns = window.mutintPreferences.columnHiddenSet(
            prefs.get("recurrent.columns", null), columnDefaults);
        var columnList = window.mutintSelectList(menu, {
            toggle: true, controls: null,
            onChange: function () {
                hiddenColumns = {};
                columnList.rows().forEach(function (li) {
                    if (!columnList.isSelected(li)) { hiddenColumns[li.getAttribute("data-value")] = true; }
                });
                prefs.set("recurrent.columns", window.mutintPreferences.columnChoice(hiddenColumns, columnDefaults));
                applyColumns();
            }
        });
        columnList.rows().forEach(function (li) {
            columnList.setSelected(li, !hiddenColumns[li.getAttribute("data-value")], true);
        });

        function applyColumns() {
            Object.keys(columnDefaults).forEach(function (key) {
                Array.prototype.forEach.call(table.querySelectorAll("[data-key='" + key + "']"), function (cell) {
                    cell.hidden = !!hiddenColumns[key];
                });
            });
            if (view === "plots") { drawPlots(shownGenes()); } else if (view === "table") { pinColumns(); }
        }

        /* The gene columns stick to the left of the scroll box, each offset by the widths
           of the shown ones before it -- `position: sticky` cannot add them up itself. */
        var scrollBox = root.querySelector(".mr-scroll");
        function pinColumns() {
            var left = 0;
            Array.prototype.forEach.call(table.querySelectorAll("thead th[data-key]"), function (th) {
                var key = th.getAttribute("data-key");
                var cells = table.querySelectorAll("[data-key='" + key + "']");
                Array.prototype.forEach.call(cells, function (cell) {
                    cell.classList.toggle("pinned", !th.hidden);
                    cell.style.left = th.hidden ? "" : left + "px";
                });
                if (!th.hidden) { left += th.getBoundingClientRect().width; }
            });
        }

        // Sized by core's js/scroll_box.js, like every table that scrolls in a box; this
        // is for when the table's tab is shown or its rows are drawn again.
        function sizeScrollBox() {
            if (window.mutintScrollBoxes) { window.mutintScrollBoxes.size(); }
        }
        window.addEventListener("resize", pinColumns);

        function shownGenes() {
            return genes.filter(function (gene) { return gene.count >= minimum; });
        }

        function cellFor(gene, sample) {
            var td = document.createElement("td");
            td.className = "mr-cell sample-palette-" + sample.palette;
            var ids = gene.cells[String(sample.id)] || [];
            ids.forEach(function (id) {
                var m = data.mutations[String(id)];
                if (!m) { return; }
                var shade = m.shades[gene.key] || "outline";
                var title = m.label + (m.annotation ? "  " + m.annotation : "")
                    + "\n" + m.type + ", " + SHADE_WORDS[shade]
                    + (counts(id) ? "" : "\n" + UNCOUNTED_WORDS)
                    + "\n" + sample.label + " (" + sample.population + ")";
                var glyph = glyphSvg(m.glyph, shade, title);
                if (m.url) {
                    var a = document.createElement("a");
                    a.href = m.url;
                    a.appendChild(glyph);
                    td.appendChild(a);
                } else {
                    td.appendChild(glyph);
                }
            });
            return td;
        }

        function drawTable(genes) {
            tbody.textContent = "";
            genes.forEach(function (gene) {
                var tr = document.createElement("tr");
                function cell(key, text) {
                    var td = document.createElement("td");
                    td.setAttribute("data-key", key);
                    td.textContent = text;
                    tr.appendChild(td);
                    return td;
                }
                cell("count", String(gene.count)).title = gene.pops + " population" + (gene.pops === 1 ? "" : "s")
                    + ", " + gene.muts + " independent mutation" + (gene.muts === 1 ? "" : "s")
                    + "\n" + gene.populations.join(", ");
                cell("gene", gene.name);
                cell("locus_tag", gene.locus_tag || "");
                cell("location", location(gene));
                cell("product", gene.product || "");
                data.samples.forEach(function (sample) { tr.appendChild(cellFor(gene, sample)); });
                tbody.appendChild(tr);
            });
            applyColumns();
            sizeScrollBox();
            empty.hidden = genes.length > 0;
        }

        /* The optional columns' words join each plot's heading when they are shown. */
        function extras(gene) {
            var parts = [];
            if (!hiddenColumns.locus_tag && gene.locus_tag) { parts.push(gene.locus_tag); }
            if (!hiddenColumns.location) { parts.push(location(gene)); }
            if (!hiddenColumns.product && gene.product) { parts.push(gene.product); }
            return parts.filter(Boolean);
        }

        /* The genes arrive sorted by count, so a heading before each run of equal counts says
           it once for the group rather than on every plot. */
        function drawPlots(genes) {
            plots.textContent = "";
            plots.classList.toggle("mr-same", scaleMode === "same");
            var pxPerBase = null;
            if (scaleMode === "same") {
                var widest = genes.reduce(function (most, gene) {
                    if (!gene.window) { return most; }
                    var span = window.mutintRecurrentPlot.windowOf(gene, data, flank);
                    return Math.max(most, span.hi - span.lo);
                }, 0);
                if (widest) { pxPerBase = window.mutintRecurrentPlot.pxPerBase(window.mutintRecurrentPlot.boxWidth(), widest); }
            }
            var last = null;
            genes.forEach(function (gene) {
                if (gene.count !== last) {
                    last = gene.count;
                    var heading = document.createElement("h3");
                    heading.className = "mr-plot-group";
                    heading.textContent = countBy === "mutations"
                        ? "Genes with " + gene.count + " " + unitWords(gene.count)
                        : "Genes mutated in " + gene.count + " " + unitWords(gene.count);
                    plots.appendChild(heading);
                }
                plots.appendChild(window.mutintRecurrentPlot.box(gene, data, extras(gene),
                                                                 { colorOf: colorOf, pxPerBase: pxPerBase, flank: flank,
                                                                   populations: colorSelect.value !== "hidden",
                                                                   fileStem: fileStem, counts: counts }));
            });
            empty.hidden = genes.length > 0;
        }

        /* The spanning mutations drawn on the shown genes while the box is off, each once
           however many genes it crosses, so the line can say how many are there uncounted. */
        function uncountedShown(genes) {
            var seen = {};
            genes.forEach(function (gene) {
                gene.mutations.forEach(function (id) { if (!counts(id)) { seen[id] = true; } });
            });
            return Object.keys(seen).length;
        }

        function refresh() {
            var genes = shownGenes();
            var uncounted = uncountedShown(genes);
            countLine.textContent = genes.length + " gene" + (genes.length === 1 ? "" : "s")
                + (countBy === "mutations" ? " with ≥ " : " mutated in ≥ ") + minimum + " " + unitWords(minimum)
                + (uncounted ? ". " + uncounted + " mutation" + (uncounted === 1 ? "" : "s")
                   + " spanning multiple genes " + (uncounted === 1 ? "is" : "are") + " shown but not counted." : "");
            if (view === "plots") { drawPlots(genes); } else if (view === "counts") { drawCounts(genes); } else { drawTable(genes); }
        }

        function setMinimum(value, save) {
            value = Math.max(1, Math.min(maxCount, Math.round(Number(value) || 1)));
            minimum = value;
            slider.value = String(value);
            if (document.activeElement !== box) { box.value = String(value); }
            if (save) { prefs.set(minKey, value); }
            refresh();
        }

        /* A collapse bar under the legend, the matrix's own (its classes come from
           breseq_table.css, which the page links): clicked, it folds away everything above
           it -- the legend, the controls, the tabs, the introduction, and up through the
           page header -- to give the table or the plots the height, and clicked again brings
           it all back. It stays put in both states, so what was folded is one click away.
           Remembered as `recurrent.options`. */
        var legend = root.querySelector(".mr-legend");

        var optionsShown = !(prefs.get("recurrent.options", null) || {}).hidden;
        function foldable() {
            var found = [], el = legend;
            while (el && el.id !== "mutint-content") {
                for (var sib = el.previousElementSibling; sib; sib = sib.previousElementSibling) { found.push(sib); }
                el = el.parentElement;
            }
            return found;
        }
        function applyOptions() {
            [legend].concat(foldable()).forEach(function (el) {
                el.classList.toggle("mutation-matrix-folded", !optionsShown);
            });
        }
        var collapseBar = document.createElement("div");
        collapseBar.className = "mutation-matrix-collapse";
        collapseBar.setAttribute("role", "button");
        collapseBar.tabIndex = 0;
        var chevron = document.createElement("i");
        chevron.setAttribute("aria-hidden", "true");
        collapseBar.appendChild(chevron);
        function drawCollapseBar() {
            chevron.className = "fa " + (optionsShown ? "fa-angle-double-up" : "fa-angle-double-down");
            collapseBar.title = optionsShown ? "Collapse everything above" : "Expand the header and the options";
            collapseBar.setAttribute("aria-label", collapseBar.title);
            collapseBar.setAttribute("aria-expanded", String(optionsShown));
            collapseBar.classList.toggle("folded", !optionsShown);
        }
        function toggleOptions() {
            optionsShown = !optionsShown;
            applyOptions();
            drawCollapseBar();
            prefs.set("recurrent.options", { hidden: !optionsShown });
            sizeScrollBox();
        }
        collapseBar.addEventListener("click", toggleOptions);
        collapseBar.addEventListener("keydown", function (event) {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggleOptions(); }
        });
        legend.parentNode.insertBefore(collapseBar, legend.nextSibling);
        applyOptions();
        drawCollapseBar();

        slider.addEventListener("input", function () { setMinimum(slider.value, false); });
        slider.addEventListener("change", function () { setMinimum(slider.value, true); });
        function commitBox() {
            var value = parseInt(box.value, 10);
            if (!isFinite(value)) { box.value = String(minimum); return; }
            setMinimum(value, true);
            box.value = String(minimum);
        }
        box.addEventListener("change", commitBox);
        box.addEventListener("keydown", function (event) {
            if (event.key === "Enter") { event.preventDefault(); commitBox(); box.blur(); }
        });

        function setView(name, save) {
            view = name;
            Array.prototype.forEach.call(root.querySelectorAll("[data-view]"), function (tab) {
                (tab.closest("li") || tab).classList.toggle("active", tab.getAttribute("data-view") === name);
            });
            tableView.hidden = name !== "table";
            plotsView.hidden = name !== "plots";
            countsView.hidden = name !== "counts";
            ["count-axis-group", "count-hatch-group", "count-export-group"].forEach(function (role) {
                root.querySelector("[data-role='" + role + "']").hidden = name !== "counts";
            });
            // The bars draw no glyphs and no gene columns: their own legend boxes replace the
            // glyph ones, above the drawing as every view's legend is.
            root.querySelector("[data-role='columns-group']").hidden = name === "counts";
            // One menu and one choice: columns of the table, words in a gene plot's heading.
            root.querySelector("[data-role='columns-title']").textContent = name === "plots" ? "Labels" : "Columns";
            showLegends();
            root.querySelector("[data-role='color-group']").hidden = name !== "plots";
            root.querySelector("[data-role='export-group']").hidden = name !== "table";
            root.querySelector("[data-role='column-color-group']").hidden = name !== "table";
            root.querySelector("[data-role='scale-group']").hidden = name !== "plots";
            root.querySelector("[data-role='flank-group']").hidden = name !== "plots";
            if (save) { prefs.set("recurrent.view", name); }
            refresh();
        }
        Array.prototype.forEach.call(root.querySelectorAll("[data-view]"), function (tab) {
            tab.addEventListener("click", function (event) {
                event.preventDefault();
                if (!tabDisabled(tab)) { setView(tab.getAttribute("data-view"), true); }
            });
        });

        if (minimum > maxCount) { minimum = maxCount; }
        slider.value = String(minimum);
        box.value = String(minimum);
        setView(view, false);
    }

    document.addEventListener("DOMContentLoaded", function () {
        Array.prototype.forEach.call(document.querySelectorAll("[data-recurrent]"), init);
    });
}());
