# Cabinet design JSON handoff

Give this specification and [example.json](example.json) to the app generating the cabinet design. Ask it to return one UTF-8 `.json` file using the version 2 format below. In the wardrobe planner, select **Import JSON** and choose the file. Import replaces the current layouts. Use **Export JSON** first if you want to keep a copy of your current work.

## Document and layouts

- Set `version` to the number `2`. Set `active` to the key of the layout to open, such as `"custom-design"`.
- `layouts` is an object that must include keys `"3"` and `"4"`, with exactly three and four bays respectively. Keep the example's empty preset layouts when supplying a single design under a custom key. A custom key starts with `custom-` and has 1–48 lowercase letters, digits or hyphens after the prefix. A custom layout can have one or more bays.
- Give each layout a `size` object with `width`, `height` and `depth` between 1 and 100,000 mm. These are the nominal outer dimensions. Include `thickness` with `internal` and `edge` board thicknesses. Use the actual design values or 18 mm each as the planner's new-layout default. Boards take up space inside the outline.
- `dividers` is an array of absolute X positions in increasing order. With N bays, supply N−1 dividers. Leave at least 100 mm between adjacent boundaries, including from X=0 to the first divider and from the last divider to the nominal cabinet width.
- `bays` lists bays from left to right. Each entry has a `name` of up to 40 characters (an empty string is allowed) and an `owner` of `"none"`, `"first"`, `"second"` or `"shared"`. A layout can also have a `name` of up to 40 characters.
- `parts` is an array of editable components. Supply a `notch` object even when disabled, using the example values. For a rectangular cabinet, use empty `features` and `radii` arrays and `"callouts": {}`.

## Coordinates and editable parts

Use whole millimetres. Face the cabinet from the front and take the bottom-left-front corner as the origin. X increases to the right, Y upward and Z toward the back. All part coordinates are relative to that cabinet origin, including when a part belongs to a bay farther right.

Every part needs a `type`, a zero-based `bay` index and a unique string `id`. Use IDs like `p-shelf-1`. IDs may contain 1–60 letters, digits, underscores or hyphens. Keep them unique across parts and outline edits in the same layout, and use the `p-` prefix to avoid built-in IDs.

| `type` | Additional fields | Meaning |
| --- | --- | --- |
| `shelf` | `x1`, `x2`, `y`, `z1`, `z2` | Left and right endpoints, shelf level, front and back Z |
| `rail` | `x1`, `x2`, `y`, `z` | Left and right endpoints, rail level and depth position |
| `divider` | `x`, `y1`, `y2`, `z1`, `z2` | Short vertical divider, with X strictly inside its bay |
| `drawer` | `x`, `y`, `z`, `width`, `height`, `depth`, `travel` | Stowed drawer's bottom-left-front corner, size and pull-out travel |
| `rack` | `x`, `y`, `z`, `width`, `height`, `depth`, `travel` | Stowed pull-out rack's bottom-left-front corner, size and pull-out travel |

For a shelf or rail, set either endpoint explicitly or use JSON `null` so that end follows the usable bay boundary. Keep both keys in the object. To attach a rail end to a short divider in its bay, optionally set `x1Anchor` or `x2Anchor` to the divider's ID. The divider must cover the rail's Y and Z. A rail can also anchor to the adjacent main divider on that end using `main-0`, `main-1`, and so on in divider-array order.

Keep parts within their assigned bay and the cabinet outline. Use positive sizes and increasing endpoints where a part has a span. Drawer travel is 1 mm through the nominal cabinet depth. Rack travel can be up to nominal depth plus 20 mm and must let some usable rail extend past the front. The example includes each supported part type.

## Shaped cabinets

- A `notch` has `enabled`, `side` (`"left"` or `"right"`), `y` (lower face), `height`, `width` (in from that side) and `depth` (in from the front). An enabled notch must fit inside its outer bay and stay between the cabinet top and bottom.
- An item in `features` has `id`, `kind` (`"cut"` or `"extend"`), `edge` (`"left"`, `"right"`, `"bottom"` or `"top"`), `at`, `start`, `end`, `offset`, `z1` and `z2`. For left or right edges, `at` is X and `start` and `end` are Y. For bottom or top edges, `at` is Y and the span is along X. The positive `offset` is the distance in or out. Each edit starts on an exposed edge over its entire span and depth band. Edits apply in array order after the side notch and must leave a connected outline without enclosed holes.
- An item in `radii` has `id`, `x`, `y`, `z` and `radius`. Pick an existing outline corner at the specified depth. The radius must fit within the adjacent edges alongside any neighbouring radii.
