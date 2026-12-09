"""Build self-contained, synthetic CoBrowse design artifacts; no production I/O.

Run from any directory with Python 3.12. Reads the adjacent proposal catalog,
writes editable Draw.io and a local HTML mock; never contacts browser sessions.
"""
import json
import html
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def diagram_page(parent, title, positions, links):
    """Append one manually composed conceptual view with explicit edge bends."""
    diagram = ET.SubElement(parent, "diagram", name=title, id=title.split()[0])
    model = ET.SubElement(diagram, "mxGraphModel", page="1", pageWidth="980", pageHeight="900", grid="1")
    graph = ET.SubElement(model, "root")
    ET.SubElement(graph, "mxCell", id="0")
    ET.SubElement(graph, "mxCell", id="1", parent="0")
    colors = {"Context": "#dcecff", "Consent": "#e9e1f7", "Access": "#dff2e7", "Evidence": "#fff0d8", "Operations": "#ffe4df"}
    for number, x, y in positions:
        entity = next(item for item in CATALOG if item["id"] == number)
        cell = ET.SubElement(graph, "mxCell", id=f"n{number}", value=entity["name"], vertex="1", parent="1",
                             style=f"rounded=1;whiteSpace=wrap;html=0;fillColor={colors[entity['group']]};strokeColor=#66758a;fontSize=17;fontColor=#1b2838;")
        ET.SubElement(cell, "mxGeometry", x=str(x), y=str(y), width="230", height="76", **{"as": "geometry"})
        badge = ET.SubElement(graph, "mxCell", id=f"badge{number}", value=f"{number:02}", vertex="1", parent=f"n{number}",
                              style="ellipse;fillColor=#23364d;strokeColor=none;fontColor=#ffffff;fontSize=12;")
        ET.SubElement(badge, "mxGeometry", x="198", y="6", width="26", height="26", **{"as": "geometry"})
    for index, (source, target, label, bends) in enumerate(links):
        edge = ET.SubElement(graph, "mxCell", id=f"e{index}", value=label, edge="1", parent="1", source=f"n{source}", target=f"n{target}",
                             style="edgeStyle=none;rounded=0;html=0;endArrow=block;strokeColor=#596a7c;fontSize=12;fontColor=#23364d;labelBackgroundColor=#ffffff;")
        geometry = ET.SubElement(edge, "mxGeometry", relative="1", **{"as": "geometry"})
        if bends:
            points = ET.SubElement(geometry, "Array", **{"as": "points"})
            for x, y in bends:
                ET.SubElement(points, "mxPoint", x=str(x), y=str(y))
    for ident, text, y, size in [("heading", title, 12, 24), ("note", "Conceptual records, not Docker/storage locations. Numbers refer to the catalog legend.", 840, 13)]:
        cell = ET.SubElement(graph, "mxCell", id=ident, value=text, vertex="1", parent="1", style=f"text;html=0;align=left;whiteSpace=wrap;fontSize={size};fontColor=#23364d;")
        ET.SubElement(cell, "mxGeometry", x="35", y=str(y), width="900", height="45", **{"as": "geometry"})


def build_diagram():
    """Create complementary ownership and access/evidence views, without auto-layout."""
    document = ET.Element("mxfile", host="CoBrowse design proposal")
    diagram_page(document, "01 Context and consent", [(1,350,85),(2,350,245),(3,350,405),(4,350,565),(13,350,725),(16,40,245),(5,660,405),(12,40,565)], [
        (1,2,"1 window : 0..n sessions",[]), (2,3,"many : many participation",[]),
        (3,4,"1 tab : 0..n visits",[]), (4,13,"many visits : derived recent entry",[]),
        (16,2,"governs",[]), (3,5,"has",[]),
        (12,3,"parent / child",[(155,443)]),
    ])
    diagram_page(document, "02 Access and evidence", [(6,40,100),(7,350,100),(14,660,100),(9,40,350),(8,350,350),(5,660,350),(11,40,650),(10,350,650),(15,660,650)], [
        (6,7,"binds",[]), (14,7,"serves",[]),
        (7,8,"1 connection : 0..n requests",[]), (8,5,"checks",[]),
        (8,9,"emits",[]),
        (9,10,"0..n related captures",[(305,388),(305,550),(465,550)]),
        (11,10,"references",[]),
        (15,5,"uses source grant",[]),
    ])
    legend = ET.SubElement(document, "diagram", name="03 Numbered legend", id="legend")
    model = ET.SubElement(legend, "mxGraphModel", page="1", pageWidth="980", pageHeight="1120")
    graph = ET.SubElement(model, "root")
    ET.SubElement(graph, "mxCell", id="0")
    ET.SubElement(graph, "mxCell", id="1", parent="0")
    for index, entity in enumerate(CATALOG):
        column, row = divmod(index, 8)
        cell = ET.SubElement(graph, "mxCell", id=f"legend{entity['id']}", vertex="1", parent="1",
                             value=f"{entity['id']:02}  {entity['name']}\n{entity['group']}\n{entity['summary']}",
                             style="rounded=1;whiteSpace=wrap;html=0;align=left;spacing=12;fontSize=14;fillColor=#f5f7fa;strokeColor=#bac5d3;fontColor=#23364d;")
        ET.SubElement(cell, "mxGeometry", x=str(30 + column * 470), y=str(25 + row * 132), width="445", height="116", **{"as": "geometry"})
    ET.indent(document)
    ET.ElementTree(document).write(ROOT / "data-model.drawio", encoding="utf-8", xml_declaration=True)


CATALOG = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
build_diagram()
template = (ROOT / "mock-template.html").read_text(encoding="utf-8")
template = template.replace("__STYLE__", (ROOT / "mock.css").read_text(encoding="utf-8"))
template = template.replace("__SCRIPT__", (ROOT / "mock.js").read_text(encoding="utf-8"))
(ROOT / "mockups.html").write_text(template.replace("__CATALOG__", json.dumps(CATALOG, ensure_ascii=False).replace("</", "<\\/")), encoding="utf-8")
print("Built editable 2-view data model plus numbered legend and 16-type interactive mock catalog.")
