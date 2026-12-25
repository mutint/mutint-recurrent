# CLAUDE.md — mutint-recurrent

The **Recurrent** page, at `/recurrent/` in the sidebar's experiment section: which genes were
mutated in several *independent* populations, by what kind of mutation, and whether those
mutations are predicted to knock the gene out. It is the gene-level question Compare's
Convergent set answers per mutation, and the first figure of an ALE paper -- a gene drawn as an
arrow with each mutation flagged above it.

One page, an About section, no models, no migrations, nothing stored. `apps.py` registers the
routes, the nav entry (by `url_name`, so a half-install leaves no dead link) and the About
section; `analysis.py` is the derivation; `glyphs.py` the type-to-glyph rule; the page's
three scripts draw the three views -- Table, Gene plots, Count plots -- from one JSON payload.

## The counting rule

**A gene counts once per population.** `count` is the number of distinct populations in which
any sample carries any mutation touching the gene. The same mutation in two populations is two
independent hits; two different mutations in one population are one; the same mutation in two
samples of one population is one. Samples with no population are one group, `(no population)`.

**A mutation counts toward every gene it touches**: the union of `genes_inactivated`,
`genes_overlapping` and `genes_promoter` on `Mutation.annotation`, read with the parallel
`locus_tags_*` lists so two copies of `insA` stay two genes when the reference tags them. A
deletion across four genes is a hit on each; an intergenic SNP between two divergent promoters
is a hit on both; an intergenic SNP outside every promoter (150 bp, breseq's rule) counts for
nothing. Nothing is re-annotated here -- the lists are the ones every import writes, so a
mutation imported before the experiment had a reference touches no gene until `./mutint
reannotate`.

**A mutation spanning multiple genes counts only when asked.** A large deletion is a hit on
every gene it removes, and a duplication or inversion on every gene inside it, which can put
a whole operon at the top of the table on the strength of one event. The **Count mutations
spanning multiple genes** box, off by default and remembered as `recurrent.span_deletions`,
decides; the server marks such a mutation `spans_genes` (a DEL, AMP, CON, INT or INV touching
more than one gene, `MULTI_GENE_TYPES`) and `recurrent.js` recounts every gene's populations
from the mutations that count, so the box costs no request. The server's own counts are what
the page shows with the box ticked. **An uncounted mutation is still drawn**, exactly as a
counted one is, in the cells and on the plots of every gene that is in the table on the
strength of its counted hits; *spans several genes; not counted* in its hover text and after
its words in the CSV marks it, and the count line under the controls says how many such
mutations are showing -- *3 mutations spanning multiple genes are shown but not counted*,
each counted once however many genes it crosses -- and says nothing when there are none. A gene none of whose mutations count is
not listed. The reader sees the deletion that took a gene out beside the hits that put it in
the table, instead of a cell that looks untouched. (A fade on the uncounted ones was tried and
asked off: it read as a fourth shade.)

**A gene can be counted by mutations instead**: the **Minimum** dropdown, populations or
mutations, remembered as `recurrent.count_by`. Mutations is the count plots' N -- distinct
(mutation, population) pairs among the mutations that count, so two different mutations in
one population are two, the same mutation in two populations is two, and the same mutation
in two samples of one population is one. `recount` keeps both on every gene (`pops`,
`muts`) and `count` is the chosen one: the minimum, the slider's range, the sort and the
plots' group headings (*Genes mutated in 7 populations* / *Genes with 7 independent
mutations*) all follow it, and the table's count column is headed **# Pops** or **# Muts**
with both numbers in its hover text. One stored minimum serves both, clamped to the mode's
maximum. The server's payload still sorts and counts by populations; the browser decides the
rest, as it does for the spanning box.

**The reader's frequency filter is deliberately not applied.** Every present call counts. The
ancestor *is* subtracted, through `calls_for_samples`, as everywhere else. The page renders no
`{% view_filter_summary %}` line saying either -- it was asked off -- so the introduction's
sentence is the only statement of the rule.

## The shade rule

Decided per (mutation, gene), because one deletion can inactivate one gene and clip the tail of
the next:

| the gene is in | shade | meaning |
|---|---|---|
| `genes_inactivated` | `solid` | breseq predicts it knocked out |
| `genes_promoter` | `gray` | in the promoter |
| `genes_overlapping` | `outline` | no inactivation predicted |

A hit confined to the last 20% of a gene is `outline`, like any other overlap: breseq never
calls such a hit inactivating, so it is already absent from `genes_inactivated`, and only the
promoter has a shade of its own. The rule reads breseq's lists alone and needs no reference,
so an experiment whose reference cannot be read still gets every shade; it has no
coordinates, no products and no plots.

## The glyphs

`glyph_for(mutation_type, snp_type, mutation_category, size_change)` reads the promoted
columns, never a display string. **The rule and the sprite are mutint-core's now**
(`mutint_common/glyphs.py`, `glyphs/sprite.html`, ids `glyph-<name>`), because mutint-genome
draws the same shapes on its rings and plugins do not import each other; this plugin's
`glyphs.py` re-exports them, the page includes core's sprite, and core's `test_glyphs`
asserts the names and the symbols agree. `GLYPHS` is the table and the legend's order. The
shade rule -- what a mutation does to the gene -- is still decided here, per gene.

- SNP by `functional_change_bucket(snp_type)`: synonymous circle, nonsynonymous square,
  nonsense tombstone, intergenic inverted diamond, **noncoding or pseudogene upright diamond**
  (the request named no glyph for these; the diamond keeps them beside intergenic).
- DEL and INS by `mutation_category`'s 50 bp cutoff: triangle / inverted triangle small,
  trapezoid / inverted trapezoid large -- a deletion narrows upward at either size and an
  insertion widens upward. **AMP follows INS**, so a small AMP (`small_indel`) is
  the small-insertion glyph.
- MOB bowtie; CON, INT **and a like-for-like SUB** parallelogram; **INV barbell** (two triangles pointing outward from a bar) -- the last two are this plugin's
  choices, the request having named neither.
- **SUB by its net size change**: longer is an insertion, shorter a deletion, equal the
  parallelogram -- never the square, which is a nonsynonymous *base* substitution and only a
  SNP can be one. Length-keeping SUBs are rare, so they share conversion's glyph rather than
  having their own. Size is breseq's net change (`mutation_category`), so a length-keeping
  SUB of any span is "small" and the parallelogram's words name no size.

The shades are CSS classes on the referencing `<svg>` (or the `<g>` round a plot flag), so the
symbols carry no paint of their own.

## The page

`views.recurrent` is the example plugin's shape plus the `ValueError` → 403 branch
`docs/plugin/views-and-urls.md` asks for. The derivation travels whole as `json_script`
(`recurrent-data`): every gene with a count of at least one, sorted by count then position,
each with its cells (`{sample id: [mutation ids]}`), coordinates and `window`; and every
mutation referred to, with its glyph, its `shades` per gene key, its label, and a
genome-browser URL when a carrying sample has reads. **The label is breseq's Mutation column
through `text_from_html`, and for a base substitution the amino-acid change alone** --
`I175F`, the codon change breseq writes after it stripped by `_CODON_CHANGE`; an indel or a
mobile element gets no annotation, because `coding (147-149/1233 nt)` says where it is and
the plot already shows that. `recurrent.js` filters by the minimum in the browser, as Compare decides in
the browser, so the slider costs no request.

**The minimum defaults to 2**, clamped to the maximum any gene reaches, and is remembered per
experiment (`recurrent.min.<exp>`); the view (`recurrent.view`) and the Columns choice
(`recurrent.columns`, `{hidden, shown}` read with `columnHiddenSet` like the matrix's) are
remembered per reader. The slider and the number box are one value, synced the way
mutint-phylogeny's zoom pair is: the slider redraws live on `input`, the box commits on change
or Enter, and the box is never rewritten while it has focus. The read-only box beside them is
the maximum, which the request asked to show.

**A collapse bar under the legend folds everything above it** -- the legend, the controls,
the tabs, the introduction and the page header -- the matrix's own bar and classes from
`breseq_table.css`, remembered as `recurrent.options`, so the table or the plots get the
height on a small screen.

**The table draws no DataTable** and sorts nothing. It scrolls in a box the script sizes to
the window, with the header stuck to the top and the gene columns stuck to the left -- the
matrix's shape -- each pinned column's `left` written by the script as the sum of the shown
ones before it, since `position: sticky` cannot add them up. The count column (headed # Pops or # Muts) is first, then Gene, then
the optional columns. Sample headers are vertical and colored by population through the same
eight colors `breseq_table.css` gives the matrix, copied into `recurrent.css` because core's
rules are scoped to `.mutation-matrix-table`; the index comes from core's `palette_indexes`,
and the color stays on the header -- the cells are plain. **Color samples by** switches the
headers between the population's color, the treatment's (sorted treatments over the same
eight, `treatment_palette` on each sample) and the header grey, one class on the table as
the matrix's own boxes do, remembered as `recurrent.column_color`; the SVG export follows it. The Columns menu reaches the
gene plots too, where its button reads **Labels**: it is one menu and one remembered choice,
and a shown column's words join each plot's heading. The count plots have neither, so it is
hidden there. A control is hidden by its `hidden` attribute, which needs the
`.mr-controls > [hidden]` rule in `recurrent.css`: Bootstrap's `.btn-group` sets a `display`
that overrides the attribute.

**Each plot is plain SVG built by `recurrent_plot.js`** -- rect, path, line, text and `<use>`
of the sprite -- in genome orientation: the x axis runs the reader's **Flanking** (`recurrent.flank`, 300 bp
by default, 0 up to `MAX_FLANK_BASES`) beyond the gene on its 3' side and beyond its promoter
region on its 5' side -- measured past the promoter, since mutations still count there and
nothing that counts may be off the drawing -- the gene a rectangle pointed at its 3' end, the
promoter band the annotator's `PROMOTER_DISTANCE` (150 bp) upstream of the start codon,
clipped where a neighbouring gene is nearer and absent where it covers the start codon (it
was the whole intergenic stretch, 581 bp on gltB), and every other gene in the window drawn
pale and clipped at its edges. The window is decided in the browser (`windowOf`), so the
server sends each gene's promoter and every gene within the largest flank
(`GeneIndex.plot_window`), and the page carries the three rules in its payload. Neighbours
are any gene type the annotator counts, rRNA and tRNA included, and **may overlap the
gene**: 758 adjacent pairs in REL606 do, and the first version took only a neighbour lying
clear of the gene, so it drew the gene beyond an overlapping one with a phantom gap and
promoter between.
**A point mutation is a pole to a lane above the
gene** ending in its glyph with the label beside it -- a base substitution, a small indel,
and a mobile element, which is drawn at its insertion point rather than over its target-site
duplication. **A large mutation -- a large deletion, amplification, conversion or inversion -- is a
bracket *below* the gene over its extent**, with the glyph and label beside the bracket's
middle and the end ticks dropped where it leaves the window. Lanes are packed
greedily outwards from the gene over each flag's *measured* extent (a canvas `measureText`,
as `mutation_matrix_svg.js` measures): a flag takes the lowest lane where its label fits to
the right of the glyph, or failing that to the left, before moving up a lane, so labels flip
left to stay on a lane rather than stacking. Every pole is drawn before every label and each
label sits on a white box, so a higher lane's pole passes behind the words it crosses rather
than through them.
The plots are grouped under a heading per count -- *Genes with 7 recurrent mutations* -- rather than
each plot repeating it. **Population labels** hides the population names on every flag (and the bar before them),
or draws them black, colored by the population's own palette index (the table's header
colors), or by its treatment (the treatment its first sample carries), remembered as
`recurrent.color`; a hidden name is still in the flag's hover title.
**Plot scale**, Fit to width / Same scale (`recurrent.scale`), chooses whether every gene fills the box or
all of them share one pixels-per-base, the widest window filling the box as it is when drawn
and the rest drawn narrower, so the plots and the SVGs downloaded from them compare gene
lengths. Under Fit the SVG is `width: 100%` and follows the window through its viewBox; under
Same scale (`.mr-same` on the container) it renders at its own `width` attribute, and one wider
than its box -- labels past the edges, or the window narrowed since -- scrolls sideways in it
rather than shrinking, which is what keeps the scale shared and the page matching the file.
Nothing redraws on resize. (The `100%` rule used to apply at both scales, so any plot wider
than the box was scaled back to fit, off the shared scale and following the window while the
narrower ones held still.)
**Export table** (CSV or SVG, table view only): the CSV is one row per shown gene, the shown
columns, then a cell per sample naming each mutation with its glyph's words and its shade; the
SVG is the table drawn (`tableSvg`) with the legends beneath. **Every SVG file starts with an
XML declaration naming UTF-8 and names Arial first** (`serialize`, `FILE_FONT_FAMILY`):
without the declaration Illustrator read the arrows and the delta as boxes, and Illustrator
substitutes nothing per glyph, so the first font it has must carry them -- Arial does where
its Helvetica does not.
**Download SVG** serialises the drawing with the sprite's symbols and the shade rules inlined
and the page's two legend boxes drawn beneath it (`legendRows`, read off the page's own
legend DOM so the two cannot list different glyphs), so the file stands alone.

## Count plots

The third tab, drawn by mutint-core's `js/count_bars.js` from bars `recurrent.js` counts
(`countsOf`): one stacked horizontal bar per shown gene, after the figure of a paper's
recurrent-gene panel (there upright). Core's **Counts** page draws an experiment's samples
or populations with the same drawer and categories. It needs
no reference, so it is never disabled.

**A bar counts independent mutations, not populations.** N, written at the end of each bar's row, is the
number of distinct (mutation, population) pairs among the gene's mutations that count -- a
different event counts again, the same event in another population counts again, the same
event in two samples of one population is one. So N can exceed the table's # Pops; it is
what # Muts shows. The
minimum, the gene order and the **Count mutations spanning multiple genes** box all apply as
they do to the other views.

**Categories are decided on the server from the glyph**: `bar_category(glyph, type)`, sent
as each mutation's `category`, with the categories and groups sent whole
(`count_categories_payload`) so the legend cannot drift. The table, the rule and the legend
helper live in `mutint_common.glyphs` beside the glyphs, re-exported from this plugin's
`glyphs.py`, because core's Counts page draws them too. A SUB is sized as
breseq sizes it, by its **net** change in length: one that lengthens counts as an insertion
(a large one with large insertions and amplifications) and one that shortens as a deletion, small or large by that net change (so 200 bp replaced
by 195 is a small deletion), and a length-keeping one -- always "small" by that rule,
whatever its span -- shares the parallelogram with gene conversions but counts in the indel
category here. `test_every_glyph_has_a_category_of_its_own` fails when core grows
a glyph this table does not name.

| group | category | glyphs | colour |
|---|---|---|---|
| wide, from the left | Insertion sequence | bowtie | `#CC79A7` |
| | Indel or multibase substitution (≤ 50 bp) | triangle, inverted triangle; a length-keeping SUB | `#999999` |
| | Deletion (> 50 bp) | trapezoid | `#000000` |
| | Insertion or amplification (> 50 bp) | inverted trapezoid | `#56B4E9` |
| | Other structural (INV, CON, INT) | parallelogram, barbell | `#FFFFFF` |
| narrow, continuing it | Nonsense | tombstone | `#D55E00` |
| | Nonsynonymous | square | `#0072B2` |
| | Synonymous | circle | `#009E73` |
| | RNA gene or pseudogene | diamond | `#F0E442` |
| | Intergenic | inverted diamond | `#E69F00` |

The table is in stacking order, left to right; the legend lists the narrow group first and
each group in the reverse of stacking order, as the figure does. **The palette is Okabe-Ito's eight plus grey and white**,
ten colours for ten categories, so it holds under the common colour-vision deficiencies;
white goes to the rarest, inversions and conversions, and the outline draws it; the
hues follow the figure's, with deletion black and indel grey by request. mutint-genome's LTEE colours
were not reused: they colour coarser types, and their red/green pair is what a colourblind-safe
palette must avoid. Every segment has a `#222` outline, which is what keeps the yellow
visible.

**Axis** (`recurrent.count_axis`): Percent draws each bar 0–100% of its own N; Count draws
every bar on one scale of raw counts, ticks at 1, 2 or 5 × 10ⁿ. **Hatch predicted
inactivating** (`recurrent.count_hatch`, off by default) hatches the part of each segment
whose shade on that gene is `solid`, at the start of the segment -- white lines on a dark
fill, black on a light one. Promoter hits (`gray`) and last-20% hits (`outline`) are not
hatched.

The drawing is its own pixel width and scrolls sideways in its box. **The legend is HTML
above the drawing, as in the other views**: a box per bar group (`count_legend`, every category listed) and a Mutation effect box shown while hatching is on,
taking the glyph legend's place in this view (`data-legend` tells the boxes apart, and the
gene plots' file legend reads only the `glyph` ones). **Export plot** gives the SVG -- with
the legend drawn in under the axis (`options.legend`), listing only the categories present,
since a file has no page around it -- XML declaration and Arial first,
through the drawer's own `serialize`, with the hatch patterns in its own `<defs>` -- or a
CSV of each gene's populations, N, and every category's count and inactivating count.

## Tests

```bash
cd mutint && ./mutint test mutint_recurrent
```

Before the plugin is in `mutint/.gitmodules`, or to run uncommitted root-checkout edits, run
from mutint-core with a settings module that adds the app, as mutint-example does:

```bash
cd mutint-core
cat > /tmp/recurrent_settings.py <<'PY'
from config.settings_local import *  # noqa: F401,F403
INSTALLED_APPS = INSTALLED_APPS + ["mutint_recurrent"]
PY
DJANGO_SETTINGS_MODULE=recurrent_settings PYTHONPATH=/tmp:../mutint-recurrent ./mutint test mutint_recurrent
```

`tests/fixture.py` is a 2000 bp reference with three CDS and a few codons set by hand so the
real annotator produces every case: a nonsense SNP, a synonymous SNP in the first 80% and one
in the last 20%, a frameshift, a promoter SNP upstream of a minus-strand gene, a deletion
clipping two genes. Samples are breseq folders through core's importer, so the annotation
under test is the one a real import gets. 39 tests.

The plots and the count plots are not under test beyond the JSON they are drawn from; they were checked by
rendering the specificity example (31 clones, known answer *nadR*, *hslU*, *mrdA*, *gltB*)
through the test client and screenshotting it headlessly; the count plots' N was checked
against a hand count of the payload for *hslU*, *ybaL* and *nadR*.
