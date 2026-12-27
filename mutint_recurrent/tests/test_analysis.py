"""The derivation: what counts, toward which gene, in which shade, and what a plot shows."""

import random
from types import SimpleNamespace

from django.test import SimpleTestCase

from mutint_import.annotate.annotator import PROMOTER_DISTANCE
from mutint_sample.tests.second_caller import SecondCallerMixin
from mutint_sample.models import Sample

from mutint_recurrent import glyphs
from mutint_recurrent.analysis import MAX_FLANK_BASES, GeneIndex, recurrent_genes
from mutint_recurrent.glyphs import BAR_CATEGORIES
from mutint_recurrent.tests import fixture as fx


def by_name(data):
    return {gene["name"]: gene for gene in data["genes"]}


class CountingTestCase(fx.RecurrentFixture):
    # Three populations. geneA: the same nonsense SNP in populations 1 and 2, and a second,
    # different mutation in population 1 -- two independent hits, not three. geneB: the
    # promoter SNP in population 3 alone.
    SAMPLES = {
        "1-1-1-1": [fx.NONSENSE_A, fx.SYNONYMOUS_A],
        "1-2-1-1": [fx.NONSENSE_A],          # a second sample of population 1
        "2-1-1-1": [fx.NONSENSE_A],
        "3-1-1-1": [fx.PROMOTER_B],
    }

    def test_a_gene_counts_once_per_population(self):
        genes = by_name(recurrent_genes(self.experiment))
        self.assertEqual(2, genes["geneA"]["count"])
        self.assertEqual(["1", "2"], genes["geneA"]["populations"])
        self.assertEqual(1, genes["geneB"]["count"])
        self.assertNotIn("geneC", genes)

    def test_the_maximum_and_the_order(self):
        data = recurrent_genes(self.experiment)
        self.assertEqual(2, data["max_count"])
        self.assertEqual(["geneA", "geneB"], [g["name"] for g in data["genes"]])

    def test_the_cells_name_the_mutations_each_sample_carries(self):
        data = recurrent_genes(self.experiment)
        gene_a = by_name(data)["geneA"]
        first = data["samples"][0]
        self.assertEqual("1", first["population"])
        ids = gene_a["cells"][str(first["id"])]
        self.assertEqual(2, len(ids))
        self.assertEqual({"SNP"}, {data["mutations"][str(i)]["type"] for i in ids})
        self.assertEqual(4, len(data["samples"]))

    def test_the_ancestors_mutations_are_subtracted(self):
        ancestor = Sample.objects.get(population__name="2")
        self.experiment.set_ancestor(ancestor)
        genes = by_name(recurrent_genes(self.experiment))
        # The nonsense SNP is ancestral now: geneA is left with population 1's synonymous
        # SNP alone, and the ancestor is no longer a column.
        self.assertEqual(1, genes["geneA"]["count"])
        self.assertEqual(["1"], genes["geneA"]["populations"])
        self.assertNotIn(ancestor.id, [s["id"] for s in recurrent_genes(self.experiment)["samples"]])


class ShadeTestCase(fx.RecurrentFixture):
    SAMPLES = {
        "1-1-1-1": [fx.NONSENSE_A, fx.SYNONYMOUS_A, fx.TERMINAL_A, fx.FRAMESHIFT_A,
                    fx.PROMOTER_B, fx.SPANNING_AB, fx.INTERGENIC_FAR],
    }

    def setUp(self):
        super().setUp()
        self.data = recurrent_genes(self.experiment)
        self.genes = by_name(self.data)

    def mutation(self, start, mutation_type):
        for entry in self.data["mutations"].values():
            if entry["start"] == start and entry["type"] == mutation_type:
                return entry
        self.fail("no %s at %d" % (mutation_type, start))

    def test_a_nonsense_snp_is_solid_and_a_tombstone(self):
        m = self.mutation(130, "SNP")
        self.assertEqual(glyphs.TOMBSTONE, m["glyph"])
        self.assertEqual("solid", m["shades"]["ECK_0001"])

    def test_a_synonymous_snp_in_the_first_80_percent_is_an_outlined_circle(self):
        m = self.mutation(160, "SNP")
        self.assertEqual(glyphs.CIRCLE, m["glyph"])
        self.assertEqual("outline", m["shades"]["ECK_0001"])

    def test_a_synonymous_snp_in_the_last_20_percent_is_outlined(self):
        # No inactivation predicted, like any other hit outside the promoter that breseq
        # does not call inactivating.
        self.assertEqual("outline", self.mutation(370, "SNP")["shades"]["ECK_0001"])

    def test_a_frameshift_is_solid(self):
        m = self.mutation(140, "DEL")
        self.assertEqual(glyphs.TRIANGLE, m["glyph"])
        self.assertEqual("solid", m["shades"]["ECK_0001"])

    def test_a_promoter_snp_counts_and_is_gray(self):
        m = self.mutation(950, "SNP")
        self.assertEqual(glyphs.DIAMOND_DOWN, m["glyph"])
        self.assertEqual("gray", m["shades"]["ECK_0002"])
        self.assertIn(m["id"], self.genes["geneB"]["mutations"])

    def test_a_deletion_clipping_two_genes_counts_for_both(self):
        m = self.mutation(350, "DEL")
        self.assertEqual(glyphs.TRAPEZOID, m["glyph"])
        self.assertEqual({"ECK_0001", "ECK_0002"}, set(m["shades"]))
        # It removes the last 51 bp of geneA and the 3' 49 bp of geneB: the tail of each,
        # which breseq does not call inactivating.
        self.assertEqual("outline", m["shades"]["ECK_0001"])
        self.assertEqual("outline", m["shades"]["ECK_0002"])
        self.assertIn(m["id"], self.genes["geneA"]["mutations"])
        self.assertIn(m["id"], self.genes["geneB"]["mutations"])

    def test_an_intergenic_snp_outside_every_promoter_counts_for_nothing(self):
        self.assertNotIn("geneC", self.genes)
        self.assertEqual({"geneA", "geneB"}, set(self.genes))

    def test_the_label_is_breseqs_own_words(self):
        m = self.mutation(130, "SNP")
        self.assertIn("G→A", m["label"])
        self.assertIn("W10*", m["annotation"])

    def test_each_mutation_carries_its_count_plot_category(self):
        self.assertEqual("nonsense", self.mutation(130, "SNP")["category"])
        self.assertEqual("synonymous", self.mutation(160, "SNP")["category"])
        self.assertEqual("indel", self.mutation(140, "DEL")["category"])
        self.assertEqual("intergenic", self.mutation(950, "SNP")["category"])
        self.assertEqual("large_deletion", self.mutation(350, "DEL")["category"])

    def test_the_payload_carries_the_count_plot_categories_in_stacking_order(self):
        keys = [c["key"] for c in self.data["bar_categories"]]
        self.assertEqual([key for key, _, _, _ in BAR_CATEGORIES], keys)
        groups = [c["group"] for c in self.data["bar_categories"]]
        # The wide bar is stacked first, and the narrow one on top of it.
        self.assertEqual(sorted(groups, key=lambda g: g != "wide"), groups)
        self.assertEqual(["narrow", "wide"], [g["key"] for g in self.data["bar_groups"]])
        for c in self.data["bar_categories"]:
            self.assertRegex(c["color"], r"^#[0-9A-Fa-f]{6}$")
        colors = [c["color"].upper() for c in self.data["bar_categories"]]
        self.assertEqual(len(colors), len(set(colors)))


class MultiGeneTestCase(fx.RecurrentFixture):
    SAMPLES = {"1-1-1-1": [fx.SPANNING_AMP, fx.AMP_IN_A]}

    def test_an_amplification_crossing_two_genes_is_marked_as_spanning(self):
        data = recurrent_genes(self.experiment)
        by_start = {m["start"]: m for m in data["mutations"].values()}
        self.assertTrue(by_start[350]["spans_genes"])
        self.assertFalse(by_start[110]["spans_genes"])
        # Both are in the payload; the page draws both and leaves the spanning one out of
        # the count unless asked.
        self.assertEqual({"geneA", "geneB"}, set(by_name(data)))


class ReferenceTestCase(fx.RecurrentFixture):
    SAMPLES = {"1-1-1-1": [fx.NONSENSE_A, fx.PROMOTER_B]}

    def setUp(self):
        super().setUp()
        self.data = recurrent_genes(self.experiment)
        self.genes = by_name(self.data)

    def test_the_gene_carries_its_coordinates_and_product(self):
        a = self.genes["geneA"]
        self.assertEqual(("test_ref", 101, 400, 1, "the first gene", "ECK_0001"),
                         (a["seq_id"], a["start"], a["end"], a["strand"], a["product"],
                          a["locus_tag"]))
        self.assertTrue(self.data["has_reference"])

    def test_the_promoter_of_a_plus_strand_gene(self):
        w = self.genes["geneA"]["window"]
        # No gene before it: the promoter is the 100 bases from the contig's start, inside
        # the annotator's 150. Every other gene on the contig is within the largest flank.
        self.assertEqual([1, 100], w["promoter"])
        self.assertEqual(["geneB", "geneC"], [n["name"] for n in w["neighbors"]])
        self.assertEqual(2000, w["contig_length"])

    def test_the_promoter_of_a_minus_strand_gene_is_capped_at_the_annotators_distance(self):
        from mutint_import.annotate.annotator import PROMOTER_DISTANCE
        w = self.genes["geneB"]["window"]
        # Upstream of a minus-strand gene is to its right: the gap to geneC is 300 bases,
        # and the band is the 150 a mutation counts in.
        self.assertEqual(150, PROMOTER_DISTANCE)
        self.assertEqual([901, 900 + PROMOTER_DISTANCE], w["promoter"])
        self.assertEqual(["geneA", "geneC"], [n["name"] for n in w["neighbors"]])

    def test_the_payload_carries_the_plots_rules(self):
        self.assertEqual(150, self.data["promoter_distance"])
        self.assertEqual(300, self.data["default_flank"])
        self.assertGreaterEqual(self.data["max_flank"], self.data["default_flank"])


class OverlapTestCase(fx.RecurrentFixture):
    """Neighbouring genes may overlap -- operon genes by their `ATGA`, a gene wholly inside
    another -- and the plot names the overlapping gene, not the one beyond it."""
    GENES = (
        ("geneA", "ECK_0001", 101, 400, "+", "the first gene"),
        ("geneY", "ECK_0009", 150, 300, "+", "a gene inside the first"),
        ("geneX", "ECK_0008", 397, 700, "+", "a gene overlapping the first's end"),
        ("geneC", "ECK_0003", 1201, 1500, "+", "the third gene"),
    )
    SAMPLES = {"1-1-1-1": [fx.NONSENSE_A, fx.SNP_X, fx.SNP_Y]}

    def setUp(self):
        super().setUp()
        self.genes = by_name(recurrent_genes(self.experiment))

    def test_an_overlapping_gene_is_among_the_neighbours(self):
        w = self.genes["geneA"]["window"]
        self.assertEqual(["geneY", "geneX", "geneC"], [n["name"] for n in w["neighbors"]])

    def test_a_start_codon_under_the_neighbour_has_no_promoter(self):
        w = self.genes["geneX"]["window"]
        self.assertIn("geneA", [n["name"] for n in w["neighbors"]])
        self.assertIsNone(w["promoter"])

    def test_a_gene_inside_another_has_no_promoter(self):
        w = self.genes["geneY"]["window"]
        self.assertIn("geneA", [n["name"] for n in w["neighbors"]])
        self.assertIsNone(w["promoter"])


class SecondCallerTestCase(SecondCallerMixin, fx.RecurrentFixture):
    SAMPLES = {"1-1-1-1": [fx.NONSENSE_A, fx.PROMOTER_B], "2-1-1-1": [fx.SYNONYMOUS_A],
               "2-2-1-1": [fx.SPANNING_AB]}

    def answers(self):
        return recurrent_genes(self.experiment)


class PlotWindowTestCase(SimpleTestCase):
    """The lookup against the rule it stands for, on genes that overlap, nest and repeat."""

    LENGTH = 9000

    def index(self, rng):
        features = []
        for number in range(rng.randint(1, 25)):
            strand = rng.choice((1, -1))
            start = rng.randint(1, self.LENGTH - 700)
            locations = [SimpleNamespace(start_1=start, end_1=start + rng.randint(5, 600),
                                         strand=strand)]
            if rng.random() < 0.2:
                again = locations[0].end_1 + rng.randint(-3, 60)
                locations.append(SimpleNamespace(start_1=again, end_1=again + 40, strand=strand))
            feature = SimpleNamespace(name="g%d" % number, locus_tag="", locations=locations,
                                      is_gene=lambda: True)
            for location in locations:
                location.feature = feature
            features.append(feature)

        class Contig:
            def __len__(contig):
                return self.LENGTH

        contig = Contig()
        contig.features = features
        contig.gene_locations = sorted((loc for f in features for loc in f.locations),
                                       key=lambda loc: (loc.start_1, loc.end_1))
        return GeneIndex({"chr": contig}), features, contig.gene_locations

    def test_it_finds_what_reading_every_gene_would(self):
        rng = random.Random(1)
        for _ in range(150):
            index, features, locations = self.index(rng)
            for feature in features:
                start, end, strand = index.span(feature)
                others = [loc for loc in locations if loc.feature is not feature]
                if strand == -1:
                    nearest = min((loc.start_1 for loc in others if loc.end_1 > end),
                                  default=self.LENGTH + 1)
                    promoter = [end + 1, min(nearest - 1, end + PROMOTER_DISTANCE)]
                else:
                    nearest = max((loc.end_1 for loc in others if loc.start_1 < start), default=0)
                    promoter = [max(nearest + 1, start - PROMOTER_DISTANCE), start - 1]
                reach = MAX_FLANK_BASES + PROMOTER_DISTANCE
                window = index.plot_window(feature)
                self.assertEqual(promoter if promoter[0] <= promoter[1] else None,
                                 window["promoter"])
                self.assertEqual(
                    [(loc.start_1, loc.end_1) for loc in others
                     if loc.end_1 >= start - reach and loc.start_1 <= end + reach],
                    [(gene["start"], gene["end"]) for gene in window["neighbors"]])
