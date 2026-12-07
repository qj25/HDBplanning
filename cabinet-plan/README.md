# Wardrobe planner

Open **index.html** in a modern browser. Keep the HTML, JavaScript, and CSS files in the same folder. The planner works offline.

## Kitchen designer

Choose **Kitchen designer** from the wardrobe header, or open **kitchen.html** directly.
The starting design contains the 3,241 × 2,473 × 2,600 mm kitchen, with the sink and waste outlet at the right of the main run as drawn.
Select an item in the top view or elevation to enter exact millimetre values, or drag to move it. Resizing applies only to that item.
In **Isometric**, choose which run to face and fade the foreground run if needed. Select a door, drawer or tray, then select the same part again to open or close it. The cabinet inspector also lists suggested contents and editable part dimensions.
Use **Room setup** to change the walls or ceiling and **Add item** to place openings and service points.
An asterisk marks dimensions or placement to confirm. Use **Save JSON** to keep a portable copy of the kitchen draft.
**Print quote drawings** includes the top view, both elevations, an isometric overview, the item and storage schedules, and outstanding fit issues.
Choose **Print / Save PDF** to print or save the set for carpenter review and quoting.
The old browser draft remains under its original storage key. The app opens and saves the revised kitchen separately.

In Chrome or Edge, **Save As…** opens a file picker. **Import JSON** and **Save As…** share the last-used folder in your browser profile. Save As suggests the last successfully imported filename, or `wardrobe-plan.json` for a new plan.

The starter wardrobe measures **1821 mm wide × 2600 mm high × 600 mm deep**. Open **Cabinet setup** to switch layouts. Select a bay to name or assign it, then use **+** in the Parts heading to add a part. Each layout keeps its own edits.

In **Cabinet setup**, use **Dimensions** to change the nominal width, height, and depth or set the internal and edge board thicknesses. The default for new layouts is 18 mm for both thicknesses. Custom layouts inherit thicknesses that are already set on the source. Thickness is visual only. Cabinet and part dimensions use nominal coordinates. Extensions can change the overall dimensions shown on the drawing. Use **Custom columns** to preview a new layout, enter exact divider X positions, or update the current divider positions. Each column needs at least 100 mm. Review changes to automatic shelf or rail spans before creating a named layout. The source layout remains available.

## Coordinates and editing

The origin is at the bottom-left-front corner as you face the wardrobe. All positions are in millimetres.

| Axis | Positive direction |
| --- | --- |
| X | Right |
| Y | Up |
| Z | From the front toward the back |

Select parts from the list or drawing. Drag their square handles in Front or Side to resize them. Drag main dividers horizontally to change neighbouring column widths. In Front, drag a drawer, pull-out rack, or short divider by its body to move it in X and Y, or use its small axis handles to move along one axis. Use the inspector and **Apply** for exact dimensions. Use the fit-width button beside End X for shelves or Width for drawers to fill the widest opening at the current height and depth. A shelf or rail can follow a bay edge. A rail end also snaps to an eligible vertical divider during resizing and follows it when it moves.

**Snap while dragging** starts off. Enable it to snap racks to eligible walls or dividers and align shelves and clothes rails with neighbouring parts. **Custom pointer** switches the drawing canvas to a crosshair.

Use **Undo** and **Redo**, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, or Ctrl+Y. Each completed drag is a single edit. Press Escape to cancel an in-progress drag.

## Cabinet outline

In **Cabinet setup**, open **Outline**, then choose **Cut in**, **Extend out**, or **Round corner**. Select an exposed edge to fill its coordinates. Set a shorter span along the edge, an offset in millimetres, and the front and back Z limits. Use **Preview** to check the result and **Apply** to keep it. Select a feature in the parts list to edit its values or drag its offset and span handles in the front view.

To round a corner, choose an inside or outside corner at the relevant depth and set its radius. A radius of zero gives a square corner. Keep the outline connected and check that edits leave enough room for the parts already in the cabinet.

## Side notch

In **Outline**, select **Side notch**, enable it, choose the side as seen from the front, and select **Apply**. The notch opens through the front and that side. **Surface Y** is the height of its lower face. **Width in from side** and **Depth from front** measure into the cabinet. Setting the notch to the cabinet's full depth opens it through the back. The notch must fit within its outer bay. A shelf can meet the lower face of the notch.

## Pull-out rack and drawer

Select a rack or drawer and use its **Pull out** slider to preview the configured travel. The rack sleeve and rear mount stay in place as its rail extends. Use **Side** to inspect each column on a common baseline and use **Side shown** to switch the direction for every column together. Use **Isometric** to see the part in the cabinet.

## Save and print

**Save As…** saves all layouts in one JSON file. **Import JSON** replaces the current layouts and accepts files from the original two-preset version. Browser draft saving is also used when the browser allows storage for a local file.

To generate editable cabinet layouts in another app, use the [JSON handoff specification](JSON-HANDOFF.md) and [importable example](example.json).

Turn on **Full measurements** for dimensions drawn directly on Front, Side, and Isometric views. Drag an overall dimension line to move its callout or select it for a numeric offset and **Reset position**. **Print drawings** shows the active layout in front, side, and isometric views. The preview has its own **Full measurements** toggle and **Print** opens the system print dialog.
