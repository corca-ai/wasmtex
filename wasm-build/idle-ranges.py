"""Let the worker ask which of pdfTeX's arrays are allocated but unwritten.

Only notes are added to web2c's generated C: where the allocator stood before
each large array, the lowest node handed out below mem_bot, and whether mem's
bounds describe its contents yet. Array sizes, allocation order and the format
layout stay as upstream has them. Refuse an unfamiliar code generator output
instead of reporting a wrong range.
"""
import pathlib
import re
import sys

path = pathlib.Path(sys.argv[1])
ini_path = path.with_name("pdftexini.c")
source, ini = path.read_text(), ini_path.read_text()


def patch(text, pattern, replacement, expected):
    text, count = re.subn(pattern, replacement, text)
    if count != expected:
        raise SystemExit(f"pdfTeX changed ({pattern}): review the idle ranges")
    return text


# One array each for a loaded format and for initex.
ini = patch(
    ini,
    r"\byzmem\s*=\s*xmallocarray\b",
    "wasmtexMemBreak = (char *) sbrk(0); wasmtexLowNode = membot;\n  yzmem = xmallocarray",
    2,
)
ini = patch(
    ini,
    r"\bfontinfo\s*=\s*xmallocarray\b",
    "wasmtexFontBreak = (char *) sbrk(0);\n  fontinfo = xmallocarray",
    2,
)
# A format load that fails part-way leaves mem filled but its bounds unset, and
# inside initex it leaves the arrays freed. Report neither until mem_end is
# set, the last bound a format load restores; initex sets hi_mem_min right after.
ini = patch(
    ini,
    r"\blibcfree\s*\(\s*fontinfo\s*\)\s*;",
    "libcfree ( fontinfo ) ; fontinfo = 0; wasmtexMemReady = 0;",
    1,
)
ini = patch(
    ini,
    r"\bmemend\s*=\s*memtop\s*;",
    "memend = memtop ; wasmtexMemReady = 1;",
    2,
)
# get_node takes nodes from the top of a free block, so the block that
# extra_mem_bot adds below mem_bot is written from its end downwards.
source = patch(
    source,
    r"(lab40:\s*)(mem\s*\[r\s*\]\.hh\s*\.v\.RH\s*=\s*-268435455L\s*;)",
    r"\1if (r < wasmtexLowNode) wasmtexLowNode = r;\n  \2",
    1,
)
path.write_text("extern int wasmtexLowNode;\n" + source)
ini_path.write_text(
    "#include <unistd.h>\n"
    "static char *wasmtexMemBreak, *wasmtexFontBreak;\n"
    "static int wasmtexMemReady;\n"
    "int wasmtexLowNode;\n"
    + ini
    + """
/* The heap's [from, to) ranges that hold only zeros: a count, that many pairs,
 * then the allocator's break, above which nothing was ever written. A range
 * counts only above the break noted before its array was allocated, because
 * malloc may start the array in memory it had handed out before. */
static unsigned wasmtexRanges[10];

static void wasmtexIdle(char *fresh, void *from, void *to)
{
    char *start = (char *) from > fresh ? (char *) from : fresh;
    if (start >= (char *) to) return;
    wasmtexRanges[1 + 2 * wasmtexRanges[0]] = (unsigned) start;
    wasmtexRanges[2 + 2 * wasmtexRanges[0]++] = (unsigned) to;
}

unsigned *wasmtexIdleRanges(void)
{
    wasmtexRanges[0] = 0;
    if (wasmtexMemReady) {
        /* The free block's two-word header sits at mem_min + 1. */
        wasmtexIdle(wasmtexMemBreak, &zmem[memmin + 3], &zmem[wasmtexLowNode]);
        wasmtexIdle(wasmtexMemBreak, &zmem[lomemmax + 1], &zmem[himemmin]);
        wasmtexIdle(wasmtexMemBreak, &zmem[memend + 1], &zmem[memmax + 1]);
    }
    /* A rejected TFM is read above fmem_ptr and abandoned there. Its length is
     * a 16-bit field, so 65536 words are left out. */
    if (fontinfo && fontmemsize - fmemptr > 65536)
        wasmtexIdle(wasmtexFontBreak, &fontinfo[fmemptr + 65536],
                    &fontinfo[fontmemsize]);
    wasmtexRanges[1 + 2 * wasmtexRanges[0]] = (unsigned) sbrk(0);
    return wasmtexRanges;
}
"""
)
