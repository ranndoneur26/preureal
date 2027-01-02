#!/usr/bin/env python3
"""Postproceso WPS del informe Fase 0: parchea los instrText de PAGE con el
formato correcto (ROMAN en la sección del índice, arabic en el cuerpo) según
el pgNumType de cada sección, y elimina el <w:pgNumType/> vacío de la portada.
Uso: python3 scripts/informe_fase0_detector_post.py <fitxer.docx>
"""
import re
import shutil
import sys
import zipfile
import tempfile
import os

path = sys.argv[1]
tmp = tempfile.mkdtemp(prefix="f0docx-")

with zipfile.ZipFile(path) as z:
    z.extractall(tmp)

doc_path = os.path.join(tmp, "word", "document.xml")
with open(doc_path, encoding="utf-8") as f:
    doc = f.read()

# 1. Elimina pgNumType vacíos (portada)
doc, n_empty = re.subn(r"<w:pgNumType/>", "", doc)

# 2. Mapa footerReference id -> formato de numeración de su sección
#    (fmt="upperRoman" -> ROMAN · fmt="decimal" -> arabic)
rels_path = os.path.join(tmp, "word", "_rels", "document.xml.rels")
with open(rels_path, encoding="utf-8") as f:
    rels = f.read()
rid_to_target = dict(re.findall(r'Id="(rId\d+)"[^>]*Target="([^"]+)"', rels))

fmt_by_footer = {}
for sect in re.findall(r"<w:sectPr[ >].*?</w:sectPr>", doc, flags=re.S):
    m = re.search(r'<w:pgNumType[^>]*w:fmt="([^"]+)"', sect)
    fmt = m.group(1) if m else None
    for rid in re.findall(r'<w:footerReference[^>]*r:id="(rId\d+)"', sect):
        target = rid_to_target.get(rid, "")
        fname = os.path.basename(target)
        if fmt == "upperRoman":
            fmt_by_footer[fname] = "ROMAN"
        elif fmt == "decimal":
            fmt_by_footer[fname] = "arabic"

with open(doc_path, "w", encoding="utf-8") as f:
    f.write(doc)

# 3. Parchea cada footer con su formato
for fname, fmt in fmt_by_footer.items():
    fpath = os.path.join(tmp, "word", fname)
    if not os.path.isfile(fpath):
        continue
    with open(fpath, encoding="utf-8") as f:
        xml = f.read()
    xml, n = re.subn(
        r"(<w:instrText[^>]*>)\s*PAGE\s*(</w:instrText>)",
        rf"\1 PAGE \\* {fmt} \\* MERGEFORMAT \2",
        xml,
    )
    with open(fpath, "w", encoding="utf-8") as f:
        f.write(xml)
    print(f"  {fname}: {n} campo(s) PAGE -> \\* {fmt}")

# 4. Dedup del TOC: párrafos con estilo TOC* cuyo hyperlink contiene un
#    PAGEREF SIN resultado cacheado (separate seguido de end sin texto) son
#    duplicados del placeholder siguiente (artefacto del script de TOC en el
#    párrafo que abre el campo). Se elimina el hyperlink huérfano.
empty_pageref = re.compile(
    r'<w:hyperlink[^>]*>(?:(?!</w:hyperlink>).)*?'
    r'<w:fldChar w:fldCharType="separate"[^>]*/>(?:\s|</w:r>|<w:r>)*'
    r'<w:fldChar w:fldCharType="end"[^>]*/>'
    r'(?:(?!</w:hyperlink>).)*?</w:hyperlink>',
    re.S,
)
doc2, n_dup = re.subn(empty_pageref, "", doc)
if n_dup:
    with open(doc_path, "w", encoding="utf-8") as f:
        f.write(doc2)
    print(f"  TOC: {n_dup} entrada(s) duplicada(s) sin número eliminada(s)")

# 4. Reempaqueta conservando el orden original
out = path + ".tmp"
with zipfile.ZipFile(path) as zin:
    names = zin.namelist()
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
    for name in names:
        zout.write(os.path.join(tmp, name), name)
shutil.move(out, path)
shutil.rmtree(tmp)
print(f"OK: {path} (pgNumType vacíos eliminados: {n_empty}; pies parcheados: {len(fmt_by_footer)})")
