# Available commands

📖 [**Commands**](COMMANDS.md) | 🚀 [**Installation**](INSTALLATION.md) | 🛠️ [**Contributing**](CONTRIBUTING.md) | 🆘 [**Troubleshooting**](TROUBLESHOOTING.md) | 📜 [**Changelog**](CHANGELOG.md)

Complete reference of the tools AI agents can use to interact with Figma.

> **Tool profiles:** All 13 groups are registered by default (`FIGMA_MCP_PROFILE=full`). You can restrict the loaded groups with `FIGMA_MCP_PROFILE` (`full`, `design`, `slim`) or `FIGMA_MCP_TOOL_GROUPS` (comma-separated list) — see [Tool Profiles](INSTALLATION.md#tool-profiles-optional--reduce-schema-token-usage). Even in `slim` mode, `batch_execute` can invoke any plugin command.

## Document and page tools

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `get_document_info` | Document analysis | Get project overview |
| `get_selection` | Current selection | What is currently selected |
| `get_node_info` | Element details | Inspect a specific component |
| `get_nodes_info` | Multiple elements info | Batch inspection |
| `scan_text_nodes` | Find all text nodes | Text audit and update |
| `get_styles` | Document styles | Color and text style audit |
| `list_channels` | List connected Figma files | See all open Figma files (with document names) and switch files via `join_channel` |
| `join_channel` | Connect to Figma | Establish communication (auto-joins when only 1 file is open) |
| `export_node_as_image` | Export assets | Generate design assets |
| `get_pages` | List pages | View all document pages |
| `create_page` | Create page | Add a new page to the document |
| `delete_page` | Delete page | Remove a specific page |
| `rename_page` | Rename page | Change a page's name |
| `set_current_page` | Switch page | Go to a specific page |

> **Auto-Join & Multi-File Note:** When **1 Figma file** is connected, you don't need to call `join_channel` — any Figma tool call auto-joins it (and multiple AI agents safely share that file via the relay's FIFO queue). When **2+ Figma files** are connected, auto-join asks you to disambiguate; use `list_channels` to see document names + channel IDs, then `join_channel(<id>)` to pick or switch files.

## Image tools

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `set_image_fill` | Apply image to node | Set product photos, avatars |
| `get_image_from_node` | Extract image metadata | Audit images in design |
| `replace_image_fill` | Swap images | Update assets, placeholders |
| `apply_image_transform` | Adjust image position/scale/rotation | Pan, zoom, rotate image inside node |
| `set_image_filters` | Apply color/light adjustments | Brightness, contrast, saturation, etc. |

**⚠️ Known Limitations:**
- **URL images**: Must be whitelisted in `manifest.json` (`allowedDomains`). Use base64 (`sourceType: "base64"`) for no restrictions.
- **Data URIs not supported**: `data:image/...` format unsupported
- **Rotation**: 90° increments only (0, 90, 180, 270)

## Creation tools

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `create_rectangle` | Basic shapes | Buttons, backgrounds |
| `create_frame` | Layout containers | Page sections, cards |
| `create_text` | Text elements | Headings, labels |
| `create_ellipse` | Circles/ovals | Profile pictures, icons |
| `create_polygon` | Polygon shapes | Custom geometric elements |
| `create_star` | Stars | Decorative elements |
| `clone_node` | Duplicate elements | Copy existing designs |
| `group_nodes` | Organize elements | Component grouping |
| `ungroup_nodes` | Separate groups | Decompose components |
| `insert_child` | Nest elements | Hierarchical structure |
| `flatten_node` | Vector operations | Boolean operations |

## Modification tools

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `set_fill_color` | Element colors | Apply brand colors |
| `set_stroke_color` | Border colors | Outline styles |
| `set_selection_colors` | Bulk recolor | Recolor icons and child groups |
| `move_node` | Positioning | Layout adjustments |
| `resize_node` | Size changes | Responsive scaling |
| `rename_node` | Rename node | Organize layers and components |
| `delete_node` | Delete elements | Clean up designs |
| `set_corner_radius` | Rounded corners | Modern UI styles |
| `set_auto_layout` | Flexbox-like layout | Component spacing |
| `set_effects` | Visual effects | Shadows, blurs (normal & progressive), glass, noise, texture & shaders |
| `list_available_shaders` | Discover shaders | List local/library/owned shaders and inspect their properties |
| `set_effect_style_id` | Apply effect styles | Consistent shadows |

## Text tools

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `set_text_content` | Update text | Copy changes |
| `set_multiple_text_contents` | Batch update | Multi-element editing |
| `set_text_align` | H/V alignment | Align text or fix RTL languages |
| `set_font_name` | Typography | Apply brand font |
| `set_font_size` | Text size | Create hierarchy |
| `set_font_weight` | Text weight | Bold/light variations |
| `set_text_style_id` | Apply text style | Use corporate typography |
| `set_letter_spacing` | Character spacing | Typography fine-tuning |
| `set_line_height` | Vertical spacing | Text readability |
| `set_paragraph_spacing` | Paragraph spacing | Content structure |
| `set_text_case` | Case transformation | UPPERCASE/lowercase/Title |
| `set_text_decoration` | Text styles | Underline/strikethrough |
| `get_styled_text_segments` | Text analysis | Rich text inspection |
| `load_font_async` | Font loading | Custom font access |

## Component tools

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `get_local_components` | Project components | Design system audit |
| `get_remote_components` | Team libraries | Access shared components |
| `create_component_instance` | Use components | Consistent UI elements |
| `set_instance_variant` | Change variant properties | Switch button states |

## FigJam tools

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `get_figjam_elements` | Read board contents | Inspect stickies, connectors, shapes, sections, stamps |
| `create_sticky` | Create sticky note | Add ideas, comments, or labels to a board |
| `set_sticky_text` | Update sticky text | Edit existing sticky content |
| `create_shape_with_text` | Create labeled shape | Flowchart nodes, process boxes, decision diamonds |
| `create_connector` | Draw connector arrow | Link stickies or shapes with flow arrows |
| `create_section` | Create section region | Group and organise content areas on the board |

## Batch & performance tools

Collapse multi-step Figma mutations into single WebSocket + plugin round-trips:

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `batch_execute` | Sequential command pipeline (1–200 steps) | Chain commands with `"$ref:<idOrIndex>.<field>"` and optional rollback |
| `batch_create_tree` | Declarative nested UI tree creation | Build a full screen/card hierarchy in one call and return `{ ref -> nodeId }` |
| `batch_modify_nodes` | Bulk property updates | Update position, size, fill/stroke, radius, opacity, auto-layout, or text across nodes |
| `batch_delete_nodes` | Bulk node deletion | Delete up to 500 nodes in a single round-trip |
| `batch_clone_and_place` | Bulk clone with overrides | Clone a node/component N times with position, size, variant, and text overrides |

## Motion & animation tools

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `get_motion_styles` | List animation styles | Retrieve built-in and local custom styles plus playhead position |
| `apply_animation_style` | Apply Motion style | Apply a built-in or custom style to nodes with duration, offset, and style options (`props`) |
| `remove_animation_style` | Remove Motion style | Remove one or all applied animation styles from a node |
| `create_custom_motion_style` | Create custom style | Define a reusable local custom animation style |
| `update_custom_motion_style` | Update custom style | Rename, reorder, or add/remove entries in a custom style |
| `apply_keyframe_track` | Apply keyframe track | Animate position, scale, rotation, opacity, size, radius, spacing, paint, or effects |
| `remove_keyframe_track` | Remove keyframe track | Remove a track for a field or pass `field="ALL"` |
| `set_timeline_duration` | Set timeline duration | Update the duration (in seconds) of a node's Motion timeline |
| `calculate_spring_curve` | Convert spring physics | Convert `mass`/`stiffness`/`damping` to normalized `CUSTOM_SPRING` bounce |
| `apply_spring_animation` | Apply spring animation | Animate node properties with physical or normalized spring bounce |
| `stagger_children_animation` | Stagger child animations | Choreograph staggered motion styles or keyframe tracks across children |
| `get_node_animations` | Inspect node animations | Read timelines, styles, keyframe tracks, and optional CSS/Motion dev specs |
| `clear_node_animations` | Clear animations | Remove all styles and keyframe tracks from a node (optionally recursive) |

## Code & spec tools

| Command | Purpose | Usage example |
|---------|---------|---------------|
| `create_node_from_jsx` | JSX → Figma layers | Create native layers from `<AutoLayout>`, `<Frame>`, `<Text>`, etc. or JSON-JSX AST |
| `extract_node_to_code` | Figma → Code | Export a node tree as React + Tailwind + Motion TSX, Figma JSX, and CSS |
| `create_code_block` | Create code block | Add a syntax-highlighted `CODE_BLOCK` or styled Code Layer card on the canvas |
| `update_code_block` | Update code block | Edit code content, language, or title on an existing code block card |
| `get_node_css` | Extract computed CSS | Get `node.getCSSAsync()`, inferred auto-layout, and bound variables |
| `manage_dev_resources` | Manage Dev Mode links | List, add, edit, or delete GitHub/Storybook/docs links on a node |
| `set_markdown_spec` | Attach Markdown spec | Add `labelMarkdown`, pinned properties, category, description, and `devStatus` |
| `get_node_specs` | Read node specs | Retrieve Markdown specs, pinned properties, categories, `devStatus`, and dev resources |
| `manage_spec_categories` | Manage spec categories | List, create, update, or remove file-level annotation categories |
| `generate_canvas_spec_card` | Generate spec card | Create a visual Spec Document Card beside a node and bind its Markdown annotations |

## Understanding coordinate systems

Figma uses two coordinate systems:

- **Global coordinates** (`absoluteBoundingBox`): Position relative to canvas origin (0,0)
- **Local coordinates** (`localPosition`): Position relative to parent node

**When to use which:**
- `get_node_info` returns both `absoluteBoundingBox` (global) and `localPosition` (local)
- `move_node` expects local coordinates (same as create operations)
- To move a node to its current position, use `localPosition.x` and `localPosition.y`

**Example:**
```
Frame at (100, 50)
  └─ Rectangle
     - absoluteBoundingBox: {x: 150, y: 80}  ← Global position
     - localPosition: {x: 50, y: 30}         ← Use for move_node
```

## Effective prompt examples

```
✅ Good: "Create a dashboard with side navigation, a header with user 
profile, and a main area with metric cards"

✅ Good: "Redesign this button component with hover states and 
better contrast ratios"

✅ Good: "Analyze the accessibility of this screen and fix the 
contrast issues"

❌ Avoid: "Make it pretty" (too vague)

❌ Avoid: "Improve the design" (no specific criteria)
```

## Usage tips

1. **Be specific:** The more detailed the instruction, the better the result
2. **Use references:** "Like the button in the previous section" helps maintain consistency
3. **Break down complex tasks:** It's better to make several small changes than one very large one
4. **Check selection:** Make sure the correct element is selected before requesting modifications
