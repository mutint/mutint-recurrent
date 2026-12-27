# Recurrent

**Recurrent**, in the sidebar's experiment section, lists the genes mutated in several
independent populations -- the usual first sign that a gene matters to the adaptation.

## What counts

A gene counts **once per population** that carries any mutation inside it or in its promoter.
So the same mutation found in two populations is two independent hits, two different mutations
in one gene in two populations are two, and a gene mutated twice in one population is one. A
mutation counts toward every gene it touches: a large deletion is a hit on each gene it
removes, and an intergenic mutation within 150 bp upstream of a gene's start is a hit on that
gene's promoter.

Mutations in the designated ancestor are left out. Your frequency filter is not applied here:
every mutation called present in a sample counts.

Set the **minimum** with the slider or the box; the box beside them shows the most any gene
reaches. The default is 2. The dropdown beside **Minimum** chooses what is counted:
**populations**, as above, or **mutations** -- a gene's independent mutations, where two
different mutations in one population count as two, the same mutation found in two
populations counts as two, and the same mutation in two samples of one population counts
once. The table's first column is headed **# Pops** or **# Muts** to match, and the table and
plots are sorted by it.

A deletion, amplification, conversion or inversion that crosses several genes is a hit on
each of them only when **Count mutations spanning multiple genes** is ticked. It is off by
default, so one event does not put a whole operon at the top of the table. With it off such a
mutation is still drawn in the cells and plots of the genes it crosses, so you can see the
deletion beside the hits that count; hovering it says it is not counted, and the line above
the table says how many such mutations are showing.

## The table

Genes down, samples across, in the order the Samples page lists them, each column colored by
its population. A cell holds one glyph per mutation that sample carries in that gene:

| glyph | mutation |
|---|---|
| circle | synonymous base substitution |
| square | nonsynonymous base substitution |
| tombstone | nonsense base substitution |
| inverted diamond | intergenic base substitution |
| diamond | base substitution in an RNA gene or pseudogene |
| triangle | small deletion (up to 50 bp) |
| inverted triangle | small insertion (up to 50 bp) |
| bowtie | mobile element insertion |
| trapezoid | large deletion |
| inverted trapezoid | large insertion or amplification |
| parallelogram | gene conversion, integration, or a substitution of several bases that keeps the length |

A substitution of several bases that changes the length is drawn as the insertion or deletion
it amounts to, small or large by its net change, as breseq classifies it.
| barbell (two triangles pointing outward from a bar) | inversion |

A glyph is **solid** when breseq predicts the mutation inactivates the gene (a nonsense
substitution, a frameshift, a mobile element or a deletion in its first 80%), **outlined** when
it does not -- including a mutation confined to the last 20% of the gene, where breseq never
predicts inactivation -- and **gray** when it is in the promoter. Hover a glyph for the mutation's details; click it to open
the genome browser at that position when the sample has reads.

The **Columns** menu adds the locus tag, the location and the description; the gene name is
always shown. **Export table** saves the rows showing as CSV, each cell naming its mutations,
or as an SVG drawing of the table with its legend, or as that drawing in a PNG image.

## Gene plots

**Gene plots** draws each gene that reaches the minimum: the gene as an arrow in its genome
orientation, the 150 bp upstream of its start codon shaded as the promoter region (the same
distance a mutation counts within), the neighbouring genes as far as **Flanking** reaches
beyond the gene and its promoter (300 bp unless you change it), and one flag per mutation at its position -- a tick for a
point mutation or a mobile element above the gene, a bracket below it over the extent of a
large deletion, amplification, conversion or inversion -- carrying the same glyph, the mutation's description (the
base and amino-acid change for a substitution) and the populations it was found in. **Fit to width** draws every gene across the page; **Same scale** draws them all at one scale,
so a long gene is long and a short one short; a plot wider than the page scrolls sideways
rather than shrinking. The **Labels** menu chooses what each heading says after the gene name: the locus tag, the
location and the description. It is the table's **Columns** menu, so a choice made in one
applies to both. **Download SVG** saves one plot as a vector
file for a figure, at whichever scale is showing, and **Download PNG** the same plot as an
image.

## Count plots

**Count plots** draws one stacked horizontal bar per gene that reaches the minimum, in the
table's order. The number at the end of each row, *N*, is the gene's **independent mutations**: a different mutation
counts again, and so does the same mutation found in another population, while the same
mutation in two samples of one population counts once. So *N* can be larger than the table's
count of populations.

Each bar is divided by the kind of mutation. Base substitutions -- intergenic, in an RNA gene
or pseudogene, synonymous, nonsynonymous, nonsense -- are a thinner bar continuing it. Large
deletions, small indels and multibase substitutions (up to 50 bp), large insertions and
amplifications, mobile element insertions, and other structural changes (inversions,
conversions) are the thick bar, from the left.
The colors are chosen to stay distinguishable to readers with the common forms of color
blindness, and the legend above the plot names them.

**Axis** chooses **Percent**, every bar as shares of its own *N*, or **Count**, every bar on
one scale of mutations. **Hatch predicted inactivating** hatches the part of each kind that
breseq predicts knocks the gene out. **Export plot** saves the plot as an SVG with its legend
drawn in, as the same picture in a PNG, or as a CSV of each gene's *N* and how many of each
kind it has.
