// This is the main code file for the Claude MCP Figma plugin
// It handles Figma API commands

// Safe color channel parser: returns a valid 0-1 number or NaN.
// Unlike `parseFloat(x) || 0`, this does NOT silently fall back to 0 (black).
function safeChannel(value) {
  if (value === undefined || value === null) return NaN;
  var n = typeof value === "number" ? value : parseFloat(value);
  return isNaN(n) ? NaN : Math.max(0, Math.min(1, n));
}

// Build a Figma paint from an {r, g, b, a?} color object.
function safePaint(color) {
  if (!color || typeof color !== "object") return null;
  var r = safeChannel(color.r);
  var g = safeChannel(color.g);
  var b = safeChannel(color.b);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
  var a = safeChannel(color.a);
  return {
    type: "SOLID",
    color: { r: r, g: g, b: b },
    opacity: isNaN(a) ? 1 : a,
  };
}

// Plugin state
const state = {
  serverPort: 3055, // Default port
  theme: "auto",
  collapsed: false,
};

// Helper function for progress updates
function sendProgressUpdate(commandId, commandType, status, progress, totalItems, processedItems, message, payload = null) {
  const update = {
    type: 'command_progress',
    commandId,
    commandType,
    status,
    progress,
    totalItems,
    processedItems,
    message,
    timestamp: Date.now()
  };

  // Add optional chunk information if present
  if (payload) {
    if (payload.currentChunk !== undefined && payload.totalChunks !== undefined) {
      update.currentChunk = payload.currentChunk;
      update.totalChunks = payload.totalChunks;
      update.chunkSize = payload.chunkSize;
    }
    update.payload = payload;
  }

  // Send to UI
  figma.ui.postMessage(update);
  console.log(`Progress update: ${status} - ${progress}% - ${message}`);

  return update;
}

// Helper: capture a compact JPG thumbnail (320px wide) for the relay status dashboard
async function captureFileThumbnailBase64() {
  try {
    var targetNode = null;
    if (typeof figma.getFileThumbnailNodeAsync === "function") {
      try {
        targetNode = await figma.getFileThumbnailNodeAsync();
      } catch (e) {}
    }
    if (!targetNode && figma.currentPage && Array.isArray(figma.currentPage.children) && figma.currentPage.children.length > 0) {
      var preferredTypes = { FRAME: true, COMPONENT: true, COMPONENT_SET: true, SECTION: true };
      targetNode = figma.currentPage.children.find(function (child) {
        return child && child.visible !== false && preferredTypes[child.type];
      }) || figma.currentPage;
    }
    if (!targetNode || typeof targetNode.exportAsync !== "function") {
      return null;
    }
    var bytes = await targetNode.exportAsync({
      format: "JPG",
      constraint: { type: "WIDTH", value: 320 },
    });
    if (!bytes || bytes.length === 0) return null;
    return figma.base64Encode(bytes);
  } catch (e) {
    return null;
  }
}

// Show UI
figma.showUI(__html__, { width: 300, height: 216, themeColors: true });

// Refresh dashboard thumbnail automatically when switching pages (only after dashboard requests one)
var _thumbnailRequested = false;
var _thumbDebounceTimer = null;
figma.on("currentpagechange", function () {
  if (!_thumbnailRequested) return;
  if (_thumbDebounceTimer) clearTimeout(_thumbDebounceTimer);
  _thumbDebounceTimer = setTimeout(async function () {
    _thumbDebounceTimer = null;
    try {
      var thumbB64 = await captureFileThumbnailBase64();
      figma.ui.postMessage({
        type: "file-thumbnail",
        documentName: (figma.root && figma.root.name) ? figma.root.name : "",
        thumbnailBase64: thumbB64,
      });
    } catch (e) {}
  }, 1200);
});

// Plugin commands from UI
figma.ui.onmessage = async (msg) => {
  switch (msg.type) {
    case "load-settings":
      try {
        const saved = await figma.clientStorage.getAsync("settings");
        if (saved && typeof saved === "object") {
          if (saved.serverPort) state.serverPort = Number(saved.serverPort);
          if (saved.theme) state.theme = String(saved.theme);
          if (typeof saved.collapsed === "boolean") state.collapsed = saved.collapsed;
        }
      } catch (e) {}
      if (state.collapsed) {
        figma.ui.resize(300, 44);
      }
      figma.ui.postMessage({
        type: "settings-loaded",
        documentName: (figma.root && figma.root.name) ? figma.root.name : "",
        editorType: typeof figma.editorType === "string" ? figma.editorType : "figma",
        settings: {
          serverPort: state.serverPort,
          theme: state.theme,
          collapsed: state.collapsed,
        },
      });
      break;
    case "resize-ui":
      figma.ui.resize(Number(msg.width) || 300, Number(msg.height) || 216);
      break;
    case "update-settings":
      updateSettings(msg);
      break;
    case "open-external": {
      const targetUrl = typeof msg.url === "string" ? msg.url.trim() : "";
      const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(targetUrl);
      const isRelease = /^https:\/\/github\.com\/selrahcnauj\/ai-talk-to-figma-mcp\/releases(\/|$)/i.test(targetUrl);
      if ((isLocal || isRelease) && typeof figma.openExternal === "function") {
        figma.openExternal(targetUrl);
      }
      break;
    }
    case "request-thumbnail": {
      _thumbnailRequested = true;
      const thumbB64 = await captureFileThumbnailBase64();
      figma.ui.postMessage({
        type: "file-thumbnail",
        documentName: (figma.root && figma.root.name) ? figma.root.name : "",
        thumbnailBase64: thumbB64,
      });
      break;
    }
    case "notify":
      figma.notify(msg.message);
      break;
    case "close-plugin":
      figma.closePlugin();
      break;
    case "execute-command":
      // Execute commands received from UI (which gets them from WebSocket)
      try {
        const result = await handleCommand(msg.command, msg.params);
        // Send result back to UI
        figma.ui.postMessage({
          type: "command-result",
          id: msg.id,
          result,
        });
      } catch (error) {
        figma.ui.postMessage({
          type: "command-error",
          id: msg.id,
          error: error.message || "Error executing command",
        });
      }
      break;
  }
};

// Listen for plugin commands from menu
figma.on("run", ({ command }) => {
  figma.ui.postMessage({ type: "auto-connect" });
});

// Update plugin settings
function updateSettings(settings) {
  if (settings.serverPort) {
    state.serverPort = Number(settings.serverPort);
  }
  if (settings.theme) {
    state.theme = String(settings.theme);
  }
  if (typeof settings.collapsed === "boolean") {
    state.collapsed = settings.collapsed;
  }

  figma.clientStorage.setAsync("settings", {
    serverPort: state.serverPort,
    theme: state.theme,
    collapsed: state.collapsed,
  });
}

// Session-wide immutable caches (safe across multiple concurrent agent sessions) and per-batch node lookup cache
const _loadedFontsCache = new Set();
const _loadedPageIds = new Set();
let _batchNodeCache = null;

async function loadPageCached(page) {
  if (!page || page.type !== "PAGE") return;
  if (_loadedPageIds.has(page.id)) return;
  await page.loadAsync();
  _loadedPageIds.add(page.id);
}

async function loadFontCached(fontName) {
  if (!fontName || !fontName.family) return;
  const family = String(fontName.family);
  const style = String(fontName.style || "Regular");
  const key = `${family}::${style}`;
  if (_loadedFontsCache.has(key)) return;
  await figma.loadFontAsync({ family, style });
  _loadedFontsCache.add(key);
}

function parseColorInput(color) {
  if (color === undefined || color === null) return null;
  const rgba = typeof parseColorToRgba === "function" ? parseColorToRgba(color) : null;
  if (rgba) {
    return safePaint(rgba);
  }
  return safePaint(color);
}

async function getNodeByIdSafe(nodeId) {
  if (!nodeId) return null;
  if (_batchNodeCache && _batchNodeCache.has(nodeId)) {
    const cached = _batchNodeCache.get(nodeId);
    if (cached && !cached.removed) {
      return cached;
    }
    _batchNodeCache.delete(nodeId);
  }
  if (figma.currentPage) {
    _loadedPageIds.add(figma.currentPage.id);
  }
  let node = await figma.getNodeByIdAsync(nodeId);
  if (!node && figma.root && figma.root.children) {
    for (const page of figma.root.children) {
      if (page.type === "PAGE" && !_loadedPageIds.has(page.id)) {
        try {
          await loadPageCached(page);
          node = await figma.getNodeByIdAsync(nodeId);
          if (node) break;
        } catch (e) {}
      }
    }
  }
  if (node && _batchNodeCache) {
    _batchNodeCache.set(nodeId, node);
  }
  return node;
}

// Handle commands from UI
async function handleCommand(command, params) {
  switch (command) {
    case "ping":
      return { status: "ok" };
    case "get_document_info":
      return await getDocumentInfo(params);
    case "get_selection":
      return await getSelection();
    case "get_node_info":
      if (!params || !params.nodeId) {
        throw new Error("Missing nodeId parameter");
      }
      return await getNodeInfo(params.nodeId, params.depth, params.fields);
    case "get_nodes_info":
      if (!params || !params.nodeIds || !Array.isArray(params.nodeIds)) {
        throw new Error("Missing or invalid nodeIds parameter");
      }
      return await getNodesInfo(params.nodeIds, params.depth, params.fields);
    case "create_rectangle":
      return await createRectangle(params);
    case "create_frame":
      return await createFrame(params);
    case "create_text":
      return await createText(params);
    case "set_fill_color":
      return await setFillColor(params);
    case "set_stroke_color":
      return await setStrokeColor(params);
    case "set_selection_colors":
      return await setSelectionColors(params);
    case "move_node":
      return await moveNode(params);
    case "resize_node":
      return await resizeNode(params);
    case "delete_node":
      return await deleteNode(params);
    case "get_styles":
      return await getStyles();
    case "get_local_components":
      return await getLocalComponents();
    // case "get_team_components":
    //   return await getTeamComponents();
    case "create_component_instance":
      return await createComponentInstance(params);
    case "export_node_as_image":
      return await exportNodeAsImage(params);
    case "set_corner_radius":
      return await setCornerRadius(params);
    case "set_text_content":
      return await setTextContent(params);
    case "clone_node":
      return await cloneNode(params);
    case "scan_text_nodes":
      return await scanTextNodes(params);
    case "set_multiple_text_contents":
      return await setMultipleTextContents(params);
    case "set_auto_layout":
      return await setAutoLayout(params);
    // Nuevos comandos para propiedades de texto
    case "set_font_name":
      return await setFontName(params);
    case "set_font_size":
      return await setFontSize(params);
    case "set_font_weight":
      return await setFontWeight(params);
    case "set_letter_spacing":
      return await setLetterSpacing(params);
    case "set_line_height":
      return await setLineHeight(params);
    case "set_paragraph_spacing":
      return await setParagraphSpacing(params);
    case "set_text_case":
      return await setTextCase(params);
    case "set_text_decoration":
      return await setTextDecoration(params);
    case "set_text_hyperlink":
      return await setTextHyperlink(params);
    case "set_text_align":
      return await setTextAlign(params);
    case "get_styled_text_segments":
      return await getStyledTextSegments(params);
    case "load_font_async":
      return await loadFontAsyncWrapper(params);
    case "get_remote_components":
      return await getRemoteComponents(params);
    case "set_effects":
      return await setEffects(params);
    case "list_available_shaders":
      return await listAvailableShaders(params);
    case "set_effect_style_id":
      return await setEffectStyleId(params);
    case "set_text_style_id":
      return await setTextStyleId(params);
    case "group_nodes":
      return await groupNodes(params);
    case "ungroup_nodes":
      return await ungroupNodes(params);
    case "flatten_node":
      return await flattenNode(params);
    case "insert_child":
      return await insertChild(params);
    case "create_ellipse":
      return await createEllipse(params);
    case "create_polygon":
      return await createPolygon(params);
    case "create_star":
      return await createStar(params);
    case "create_vector":
      return await createVector(params);
    case "create_line":
      return await createLine(params);
    case "create_component_from_node":
      return await createComponentFromNode(params);
            case "create_component_set":
      return await createComponentSet(params);
    case "set_instance_variant":
      return await setInstanceVariant(params);
    case "add_component_property":
      return await addComponentProperty(params);
    case "bind_component_property":
      return await bindComponentProperty(params);
    case "delete_component_property":
      return await deleteComponentProperty(params);
    case "get_component_properties":
      return await getComponentProperties(params);
    case "expose_nested_instance":
      return await exposeNestedInstance(params);
    case "create_slot":
      return await createSlotNode(params);
    case "add_component_property":
      return await addComponentProperty(params);
    case "bind_component_property":
      return await bindComponentProperty(params);
    case "delete_component_property":
      return await deleteComponentProperty(params);
    case "get_component_properties":
      return await getComponentProperties(params);
    case "create_page":
      return await createPage(params);
    case "delete_page":
      return await deletePage(params);
    case "rename_page":
      return await renamePage(params);
    case "get_pages":
      return await getPages();
    case "set_current_page":
      return await setCurrentPage(params);
    case "rename_node":
      return await renameNode(params);
    case "set_image_fill":
      return await setImageFill(params);
    case "get_image_from_node":
      return await getImageFromNode(params);
    case "replace_image_fill":
      return await replaceImageFill(params);
    // COMMENTED OUT: get_image_bytes - Issues pending investigation
    // case "get_image_bytes":
    //   return await getImageBytes(params);
    case "apply_image_transform":
      return await applyImageTransform(params);
    case "set_image_filters":
      return await setImageFilters(params);
    case "rotate_node":
      return await rotateNode(params);
    case "set_node_properties":
      return await setNodeProperties(params);
    case "reorder_node":
      return await reorderNode(params);
    case "duplicate_page":
      return await duplicatePage(params);
    case "convert_to_frame":
      return await convertToFrame(params);
    case "set_gradient":
      return await setGradient(params);
    case "boolean_operation":
      return await booleanOperation(params);
    case "set_svg":
      return await setSvg(params);
    case "get_svg":
      return await getSvg(params);
    case "set_image":
      return await setImage(params);
    case "set_grid":
      return await setGrid(params);
    case "get_grid":
      return await getGrid(params);
    case "set_guide":
      return await setGuide(params);
    case "get_guide":
      return await getGuide(params);
    case "set_annotation":
      return await setAnnotation(params);
    case "get_annotation":
      return await getAnnotation(params);
    case "get_variables":
      return await getVariables(params);
    case "set_variable":
      return await setVariable(params);
    case "rename_variable":
      return await renameVariable(params);
    case "batch_rename_variables":
      return await batchRenameVariables(params);
    case "batch_set_text_contents":
      return await batchSetTextContents(params);
    case "delete_variable":
      return await deleteVariable(params);
    case "apply_variable_to_node":
      return await applyVariableToNode(params);
    case "batch_bind_variables":
      return await batchBindVariables(params);
    case "switch_variable_mode":
      return await switchVariableMode(params);
    // ── FigJam commands ──────────────────────────────────────────────────
    case "get_figjam_elements":
      return await getFigJamElements();
    case "create_sticky":
      return await createSticky(params);
    case "set_sticky_text":
      return await setStickyText(params);
    case "create_shape_with_text":
      return await createShapeWithText(params);
    case "create_connector":
      return await createConnector(params);
    case "create_section":
      return await createSection(params);
    case "set_reactions":
      return await setReactions(params);
    case "get_reactions":
      return await getReactions(params);
    case "detach_instance":
      return await detachInstance(params);
    case "create_text_style":
      return await createTextStyle(params);
    case "create_paint_style":
      return await createPaintStyle(params);
    case "create_effect_style":
      return await createEffectStyle(params);
    // ── Figma Motion commands ────────────────────────────────────────────
    case "get_motion_styles":
      return await getMotionStyles(params);
    case "apply_animation_style":
      return await applyAnimationStyle(params);
    case "remove_animation_style":
      return await removeAnimationStyle(params);
    case "create_custom_motion_style":
      return await createCustomMotionStyle(params);
    case "update_custom_motion_style":
      return await updateCustomMotionStyle(params);
    case "apply_keyframe_track":
      return await applyKeyframeTrack(params);
    case "remove_keyframe_track":
      return await removeKeyframeTrack(params);
    case "set_timeline_duration":
      return await setTimelineDuration(params);
    case "calculate_spring_curve":
      return await calculateSpringCurve(params);
    case "apply_spring_animation":
      return await applySpringAnimation(params);
    case "stagger_children_animation":
      return await staggerChildrenAnimation(params);
    case "get_node_animations":
      return await getNodeAnimations(params);
    case "clear_node_animations":
      return await clearNodeAnimations(params);
    // ── Figma Code, JSX & Spec commands ──────────────────────────────────
    case "create_node_from_jsx":
      return await createNodeFromJsx(params);
    case "extract_node_to_code":
      return await extractNodeToCode(params);
    case "create_code_block":
      return await createCodeBlock(params);
    case "update_code_block":
      return await updateCodeBlock(params);
    case "get_node_css":
      return await getNodeCss(params);
    case "manage_dev_resources":
      return await manageDevResources(params);
    case "set_markdown_spec":
      return await setMarkdownSpec(params);
    case "get_node_specs":
      return await getNodeSpecs(params);
    case "manage_spec_categories":
      return await manageSpecCategories(params);
    case "generate_canvas_spec_card":
      return await generateCanvasSpecCard(params);
    // ── Batching & Performance commands ──────────────────────────────────
    case "batch_execute":
      return await batchExecute(params);
    case "batch_create_tree":
      return await batchCreateTree(params);
    case "batch_modify_nodes":
      return await batchModifyNodes(params);
    case "batch_delete_nodes":
      return await batchDeleteNodes(params);
    case "batch_clone_and_place":
      return await batchCloneAndPlace(params);
    default:
      throw new Error(`Unknown command: ${command}`);
  }
};

// Command implementations

async function getDocumentInfo(params) {
  await loadPageCached(figma.currentPage);
  const page = figma.currentPage;
  const limit = params && typeof params.limit === "number" && params.limit > 0 ? params.limit : undefined;
  const rawChildren = limit !== undefined ? page.children.slice(0, limit) : page.children;
  return {
    id: page.id,
    name: page.name,
    type: page.type,
    childCount: page.children.length,
    children: rawChildren.map((node) => ({
      id: node.id,
      name: node.name,
      type: node.type,
    })),
  };
}

async function getSelection() {
  return {
    selectionCount: figma.currentPage.selection.length,
    selection: figma.currentPage.selection.map((node) => ({
      id: node.id,
      name: node.name,
      type: node.type,
      visible: node.visible,
    })),
  };
}

function round2(n) {
  return typeof n === "number" ? Math.round(n * 100) / 100 : n;
}

function serializePaintForShallow(paint) {
  if (!paint || typeof paint !== "object") return paint;
  const out = { type: paint.type };
  if (paint.visible === false) out.visible = false;
  if (paint.opacity !== undefined && paint.opacity !== 1) out.opacity = round2(paint.opacity);
  if (paint.blendMode && paint.blendMode !== "NORMAL") out.blendMode = paint.blendMode;
  if (paint.color) {
    out.color = {
      r: paint.color.r,
      g: paint.color.g,
      b: paint.color.b,
      a: paint.opacity !== undefined ? paint.opacity : 1,
    };
  }
  if (Array.isArray(paint.gradientStops)) {
    out.gradientStops = paint.gradientStops.map((stop) => ({
      position: stop.position,
      color: stop.color
        ? {
            r: stop.color.r,
            g: stop.color.g,
            b: stop.color.b,
            a: stop.color.a !== undefined ? stop.color.a : 1,
          }
        : undefined,
    }));
  }
  return out;
}

function serializeNodeShallow(node, maxDepth = 1, currentDepth = 0, fieldSet = null) {
  if (!node) return null;
  if (node.type === "VECTOR" && currentDepth > 0) {
    return null;
  }

  const want = (field) => !fieldSet || fieldSet.has(field);
  const doc = {
    id: node.id,
    name: node.name,
    type: node.type,
  };

  if (want("fills") && "fills" in node && Array.isArray(node.fills) && node.fills.length > 0) {
    doc.fills = node.fills.map(serializePaintForShallow);
  }

  if (want("strokes") && "strokes" in node && Array.isArray(node.strokes) && node.strokes.length > 0) {
    doc.strokes = node.strokes.map(serializePaintForShallow);
  }

  if (want("cornerRadius") && "cornerRadius" in node && typeof node.cornerRadius === "number") {
    doc.cornerRadius = node.cornerRadius;
  }

  if (want("absoluteBoundingBox") && "absoluteBoundingBox" in node && node.absoluteBoundingBox) {
    const bb = node.absoluteBoundingBox;
    doc.absoluteBoundingBox = {
      x: round2(bb.x),
      y: round2(bb.y),
      width: round2(bb.width),
      height: round2(bb.height),
    };
  }

  if (want("localPosition") && "x" in node && "y" in node) {
    doc.localPosition = {
      x: round2(node.x),
      y: round2(node.y),
    };
  }

  if (want("characters") && node.type === "TEXT") {
    doc.characters = node.characters;
  }

  if (want("style") && node.type === "TEXT") {
    const fn = node.fontName !== figma.mixed && node.fontName ? node.fontName : null;
    const ls = node.letterSpacing !== figma.mixed && node.letterSpacing && typeof node.letterSpacing === "object"
      ? node.letterSpacing.value
      : undefined;
    const lh = node.lineHeight !== figma.mixed && node.lineHeight && typeof node.lineHeight === "object" && "value" in node.lineHeight
      ? node.lineHeight.value
      : undefined;
    const styleObj = {};
    if (fn && fn.family) styleObj.fontFamily = fn.family;
    if (fn && fn.style) styleObj.fontStyle = fn.style;
    if (node.fontSize !== figma.mixed && node.fontSize !== undefined) styleObj.fontSize = node.fontSize;
    if (node.textAlignHorizontal !== undefined) styleObj.textAlignHorizontal = node.textAlignHorizontal;
    if (ls !== undefined) styleObj.letterSpacing = ls;
    if (lh !== undefined) styleObj.lineHeightPx = lh;
    if (Object.keys(styleObj).length > 0) {
      doc.style = styleObj;
    }
  }

  if ("children" in node && Array.isArray(node.children)) {
    if (currentDepth >= maxDepth) {
      const stubs = [];
      for (let i = 0; i < node.children.length; i++) {
        const c = node.children[i];
        if (c.type !== "VECTOR") {
          stubs.push({ id: c.id, name: c.name, type: c.type });
        }
      }
      doc.children = stubs;
      if (stubs.length > 0) {
        doc._childrenTruncated = true;
      }
    } else {
      const children = [];
      for (let i = 0; i < node.children.length; i++) {
        const childDoc = serializeNodeShallow(
          node.children[i],
          maxDepth,
          currentDepth + 1,
          fieldSet
        );
        if (childDoc !== null) {
          children.push(childDoc);
        }
      }
      doc.children = children;
    }
  }

  return doc;
}

async function getNodeInfo(nodeId, depth = 1, fields = null) {
  const node = await getNodeByIdSafe(nodeId);

  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  const maxDepth = typeof depth === "number" ? depth : 1;
  const fieldSet = Array.isArray(fields) && fields.length > 0 ? new Set(fields) : null;
  return serializeNodeShallow(node, maxDepth, 0, fieldSet);
}

async function getNodesInfo(nodeIds, depth = 1, fields = null) {
  try {
    // Load all nodes in parallel
    const nodes = await Promise.all(
      nodeIds.map((id) => getNodeByIdSafe(id))
    );

    // Filter out any null values (nodes that weren't found)
    const validNodes = nodes.filter((node) => node !== null);
    const maxDepth = typeof depth === "number" ? depth : 1;
    const fieldSet = Array.isArray(fields) && fields.length > 0 ? new Set(fields) : null;

    return validNodes.map((node) => ({
      nodeId: node.id,
      document: serializeNodeShallow(node, maxDepth, 0, fieldSet),
    }));
  } catch (error) {
    throw new Error(`Error getting nodes info: ${error.message}`);
  }
}

async function createRectangle(params) {
  const {
    x = 0,
    y = 0,
    width = 100,
    height = 100,
    name = "Rectangle",
    parentId,
    fillColor,
    strokeColor,
    strokeWeight,
  } = params || {};

  const rect = figma.createRectangle();
  rect.x = x;
  rect.y = y;
  rect.resize(width, height);
  rect.name = name;

  // Set fill color if provided
  if (fillColor) {
    var fillPaint = safePaint(fillColor);
    if (fillPaint) rect.fills = [fillPaint];
  }

  // Set stroke color and weight if provided
  if (strokeColor) {
    var strokePaint = safePaint(strokeColor);
    if (strokePaint) rect.strokes = [strokePaint];
  }

  // Set stroke weight if provided
  if (strokeWeight !== undefined) {
    rect.strokeWeight = strokeWeight;
  }

  // If parentId is provided, append to that node, otherwise append to current page
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(rect);
  } else {
    figma.currentPage.appendChild(rect);
  }

  return {
    id: rect.id,
    name: rect.name,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    parentId: rect.parent ? rect.parent.id : undefined,
  };
}

async function createFrame(params) {
  const {
    x = 0,
    y = 0,
    width = 100,
    height = 100,
    name = "Frame",
    parentId,
    fillColor,
    strokeColor,
    strokeWeight,
  } = params || {};

  const frame = figma.createFrame();
  frame.x = x;
  frame.y = y;
  frame.resize(width, height);
  frame.name = name;

  // Set fill color if provided (invalid color → skip, keeping Figma default)
  if (fillColor) {
    var fillPaint = safePaint(fillColor);
    if (fillPaint) frame.fills = [fillPaint];
  }

  // Set stroke color and weight if provided (invalid color → skip)
  if (strokeColor) {
    var strokePaint = safePaint(strokeColor);
    if (strokePaint) frame.strokes = [strokePaint];
  }

  // Set stroke weight if provided
  if (strokeWeight !== undefined) {
    frame.strokeWeight = strokeWeight;
  }

  // If parentId is provided, append to that node, otherwise append to current page
  var targetParent = figma.currentPage;
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    targetParent = parentNode;
  }
  targetParent.appendChild(frame);

  // Auto-Grid logic: if parent is a PAGE, add a standard column grid (hidden by default)
  if (targetParent.type === "PAGE") {
    var colCount = 4; // Mobile
    if (width >= 1024) colCount = 12; // Desktop
    else if (width >= 768) colCount = 8; // Tablet

    frame.layoutGrids = [
      {
        pattern: "COLUMNS",
        alignment: "STRETCH",
        count: colCount,
        gutterSize: 20,
        offset: 20,
        visible: false,
        color: { r: 1, g: 0, b: 0, a: 0.1 },
      },
    ];
  }

  return {
    id: frame.id,
    name: frame.name,
    x: frame.x,
    y: frame.y,
    width: frame.width,
    height: frame.height,
    fills: frame.fills,
    strokes: frame.strokes,
    strokeWeight: frame.strokeWeight,
    parentId: frame.parent ? frame.parent.id : undefined,
  };
}

async function createText(params) {
  const {
    x = 0,
    y = 0,
    text = "Text",
    fontSize = 14,
    fontWeight = 400,
    fontColor = { r: 0, g: 0, b: 0, a: 1 }, // Default to black
    name = "Text",
    parentId,
    textAlignHorizontal,
    textAutoResize,
    width,
  } = params || {};

  // Map common font weights to Figma font styles
  const getFontStyle = (weight) => {
    switch (weight) {
      case 100:
        return "Thin";
      case 200:
        return "Extra Light";
      case 300:
        return "Light";
      case 400:
        return "Regular";
      case 500:
        return "Medium";
      case 600:
        return "Semi Bold";
      case 700:
        return "Bold";
      case 800:
        return "Extra Bold";
      case 900:
        return "Black";
      default:
        return "Regular";
    }
  };

  const textNode = figma.createText();
  textNode.x = x;
  textNode.y = y;
  textNode.name = name;
  try {
    await loadFontCached({
      family: "Inter",
      style: getFontStyle(fontWeight),
    });
    textNode.fontName = { family: "Inter", style: getFontStyle(fontWeight) };
    textNode.fontSize = parseInt(fontSize);
  } catch (error) {
    console.error("Error setting font size", error);
  }
  await setCharacters(textNode, text);

  // Set text color
  const paintStyle = {
    type: "SOLID",
    color: {
      r: parseFloat(fontColor.r) || 0,
      g: parseFloat(fontColor.g) || 0,
      b: parseFloat(fontColor.b) || 0,
    },
    opacity: parseFloat(fontColor.a) || 1,
  };
  textNode.fills = [paintStyle];

  // Set text alignment if provided
  if (textAlignHorizontal && ["LEFT", "CENTER", "RIGHT", "JUSTIFIED"].includes(textAlignHorizontal)) {
    textNode.textAlignHorizontal = textAlignHorizontal;
  }

  // Set text auto resize if provided (WIDTH_AND_HEIGHT, HEIGHT, NONE, TRUNCATE)
  if (textAutoResize && ["WIDTH_AND_HEIGHT", "HEIGHT", "NONE", "TRUNCATE"].includes(textAutoResize)) {
    textNode.textAutoResize = textAutoResize;
  }

  // Set width if provided (useful with textAutoResize "HEIGHT" for fixed-width wrapping text)
  if (width && typeof width === "number" && width > 0) {
    textNode.resize(width, textNode.height);
  }

  // If parentId is provided, append to that node, otherwise append to current page
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(textNode);
  } else {
    figma.currentPage.appendChild(textNode);
  }

  return {
    id: textNode.id,
    name: textNode.name,
    x: textNode.x,
    y: textNode.y,
    width: textNode.width,
    height: textNode.height,
    characters: textNode.characters,
    fontSize: textNode.fontSize,
    fontWeight: fontWeight,
    fontColor: fontColor,
    fontName: textNode.fontName,
    fills: textNode.fills,
    parentId: textNode.parent ? textNode.parent.id : undefined,
  };
}

async function setFillColor(params) {
  const {
    nodeId,
    color,
  } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (!("fills" in node)) {
    throw new Error(`Node does not support fills: ${nodeId}`);
  }

  const fillPaint = safePaint(color);
  if (!fillPaint) {
    throw new Error("Invalid color data received from MCP layer.");
  }

  node.fills = [fillPaint];

  return {
    id: node.id,
    name: node.name,
    fills: [fillPaint],
  };
}

async function setStrokeColor(params) {
  const {
    nodeId,
    color,
    strokeWeight,
  } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (!("strokes" in node)) {
    throw new Error(`Node does not support strokes: ${nodeId}`);
  }

  const strokePaint = safePaint(color);
  if (!strokePaint) {
    throw new Error("Invalid color data received from MCP layer.");
  }

  node.strokes = [strokePaint];

  if (strokeWeight !== undefined) {
    node.strokeWeight = parseFloat(strokeWeight);
  }

  return {
    id: node.id,
    name: node.name,
    strokes: node.strokes,
    strokeWeight: "strokeWeight" in node ? node.strokeWeight : undefined,
  };
}

async function setSelectionColors(params) {
  const { nodeId, r, g, b, a, commandId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (r === undefined || g === undefined || b === undefined) {
    throw new Error("RGB components (r, g, b) are required");
  }

  const newColor = {
    r: parseFloat(r),
    g: parseFloat(g),
    b: parseFloat(b),
  };
  const opacity = a !== undefined ? parseFloat(a) : 1;

  // Get all descendant nodes + the target node itself
  let targets = [];
  if ("findAll" in node) {
    targets = [node].concat(node.findAll(() => true));
  } else {
    targets = [node];
  }

  let changedCount = 0;
  const totalNodes = targets.length;
  const chunkSize = 200; // Process 200 nodes at a time

  sendProgressUpdate(commandId, "set_selection_colors", "started", 0, totalNodes, 0, `Starting color update for ${totalNodes} nodes...`);

  for (let i = 0; i < totalNodes; i += chunkSize) {
    const chunk = targets.slice(i, i + chunkSize);
    
    for (const n of chunk) {
      let nodeModified = false;

      // Update strokes
      if ("strokes" in n && Array.isArray(n.strokes) && n.strokes.length > 0) {
        let strokesChanged = false;
        const newStrokes = n.strokes.map(s => {
          if (s.type === "SOLID") {
            // Only update if color or opacity is different
            if (s.color.r !== newColor.r || s.color.g !== newColor.g || s.color.b !== newColor.b || s.opacity !== opacity) {
              strokesChanged = true;
              return Object.assign({}, s, { color: newColor, opacity: opacity });
            }
          }
          return s;
        });
        
        if (strokesChanged) {
          n.strokes = newStrokes;
          nodeModified = true;
        }
      }

      // Update fills
      if ("fills" in n && Array.isArray(n.fills) && n.fills.length > 0) {
        let fillsChanged = false;
        const newFills = n.fills.map(f => {
          if (f.type === "SOLID" && f.visible !== false) {
            // Only update if color or opacity is different
            if (f.color.r !== newColor.r || f.color.g !== newColor.g || f.color.b !== newColor.b || f.opacity !== opacity) {
              fillsChanged = true;
              return Object.assign({}, f, { color: newColor, opacity: opacity, visible: true });
            }
          }
          return f;
        });

        if (fillsChanged) {
          n.fills = newFills;
          nodeModified = true;
        }
      }

      if (nodeModified) {
        changedCount++;
      }
    }

    // After each chunk, yield to main thread and send progress
    const processedCount = Math.min(i + chunkSize, totalNodes);
    const progress = Math.round((processedCount / totalNodes) * 100);
    
    sendProgressUpdate(commandId, "set_selection_colors", "in_progress", progress, totalNodes, processedCount, `Processed ${processedCount}/${totalNodes} nodes...`);
    
    // Tiny delay to breathe
    await new Promise(resolve => setTimeout(resolve, 1));
  }

  return {
    id: node.id,
    name: node.name,
    nodesChanged: changedCount,
    totalProcessed: totalNodes
  };
}

async function moveNode(params) {
  const { nodeId, x, y } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (x === undefined || y === undefined) {
    throw new Error("Missing x or y parameters");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (!("x" in node) || !("y" in node)) {
    throw new Error(`Node does not support position: ${nodeId}`);
  }

  node.x = x;
  node.y = y;

  return {
    id: node.id,
    name: node.name,
    x: node.x,
    y: node.y,
  };
}

async function resizeNode(params) {
  const { nodeId, width, height } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (width === undefined || height === undefined) {
    throw new Error("Missing width or height parameters");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (!("resize" in node)) {
    throw new Error(`Node does not support resizing: ${nodeId}`);
  }

  node.resize(width, height);

  return {
    id: node.id,
    name: node.name,
    width: node.width,
    height: node.height,
  };
}

async function deleteNode(params) {
  const { nodeId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  // Save node info before deleting
  const nodeInfo = {
    id: node.id,
    name: node.name,
    type: node.type,
  };

  node.remove();

  return nodeInfo;
}

async function getStyles() {
  const styles = {
    colors: await figma.getLocalPaintStylesAsync(),
    texts: await figma.getLocalTextStylesAsync(),
    effects: await figma.getLocalEffectStylesAsync(),
    grids: await figma.getLocalGridStylesAsync(),
  };

  return {
    colors: styles.colors.map((style) => ({
      id: style.id,
      name: style.name,
      key: style.key,
      paint: style.paints[0],
    })),
    texts: styles.texts.map((style) => ({
      id: style.id,
      name: style.name,
      key: style.key,
      fontSize: style.fontSize,
      fontName: style.fontName,
    })),
    effects: styles.effects.map((style) => ({
      id: style.id,
      name: style.name,
      key: style.key,
    })),
    grids: styles.grids.map((style) => ({
      id: style.id,
      name: style.name,
      key: style.key,
    })),
  };
}

async function getLocalComponents() {
  await figma.loadAllPagesAsync();

  const components = figma.root.findAllWithCriteria({
    types: ["COMPONENT"],
  });

  return {
    count: components.length,
    components: components.map((component) => ({
      id: component.id,
      name: component.name,
      key: "key" in component ? component.key : null,
    })),
  };
}

// async function getTeamComponents() {
//   try {
//     const teamComponents =
//       await figma.teamLibrary.getAvailableComponentsAsync();

//     return {
//       count: teamComponents.length,
//       components: teamComponents.map((component) => ({
//         key: component.key,
//         name: component.name,
//         description: component.description,
//         libraryName: component.libraryName,
//       })),
//     };
//   } catch (error) {
//     throw new Error(`Error getting team components: ${error.message}`);
//   }
// }

async function createComponentInstance(params) {
  const { componentKey, x = 0, y = 0, parentId } = params || {};

  if (!componentKey) {
    throw new Error("Missing componentKey parameter");
  }

  try {
    console.log(`Looking for component with key: ${componentKey}...`);

    let component = null;

    // Try to find the component locally first (faster than import)
    try {
      // First check current page (fastest)
      const currentPageComponents = figma.currentPage.findAllWithCriteria({
        types: ["COMPONENT"]
      });
      component = currentPageComponents.find(c => c.key === componentKey);

      if (!component) {
        // Load all pages and search entire document
        console.log(`Not on current page, searching all pages...`);
        await figma.loadAllPagesAsync();
        const allComponents = figma.root.findAllWithCriteria({
          types: ["COMPONENT"]
        });
        component = allComponents.find(c => c.key === componentKey);
      }

      if (component) {
        console.log(`Found component locally: ${component.name}`);
      }
    } catch (findError) {
      console.log(`Error searching locally: ${findError.message}`);
    }

    // If not found locally, try importing (for remote/team library components)
    if (!component) {
      console.log(`Component not found locally, trying import...`);

      let timeoutId;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error("Timeout while importing component (10s). The component may be in a team library you don't have access to."));
        }, 10000);
      });

      const importPromise = figma.importComponentByKeyAsync(componentKey);

      component = await Promise.race([importPromise, timeoutPromise])
        .finally(() => {
          clearTimeout(timeoutId);
        });
    }

    console.log(`Component ready, creating instance...`);

    // Create instance and set properties in a separate try block to handle errors specifically from this step
    try {
      const instance = component.createInstance();
      instance.x = x;
      instance.y = y;

      // Add to parent (explicit parentId or currentPage fallback)
      if (parentId) {
        const parentNode = await getNodeByIdSafe(parentId);
        if (!parentNode) {
          throw new Error(`Parent node not found with ID: ${parentId}`);
        }
        if (!("appendChild" in parentNode)) {
          throw new Error(`Parent node does not support children: ${parentId}`);
        }
        parentNode.appendChild(instance);
      } else {
        figma.currentPage.appendChild(instance);
      }

      console.log(`Component instance created and added to ${parentId ? 'parent ' + parentId : 'page'} successfully`);

      return {
        id: instance.id,
        name: instance.name,
        x: instance.x,
        y: instance.y,
        width: instance.width,
        height: instance.height,
        componentId: instance.componentId,
      };
    } catch (instanceError) {
      console.error(`Error creating component instance: ${instanceError.message}`);
      throw new Error(`Error creating component instance: ${instanceError.message}`);
    }
  } catch (error) {
    console.error(`Detailed error creating component instance: ${error.message || "Unknown error"}`);
    console.error(`Stack trace: ${error.stack || "Not available"}`);

    // Provide more helpful error messages for common failure scenarios
    if (error.message.includes("timeout") || error.message.includes("Timeout")) {
      throw new Error(`The component import timed out after 10 seconds. This usually happens with complex remote components or network issues. Try again later or use a simpler component.`);
    } else if (error.message.includes("not found") || error.message.includes("Not found")) {
      throw new Error(`Component with key "${componentKey}" not found. Make sure the component exists and is accessible in your document or team libraries.`);
    } else if (error.message.includes("permission") || error.message.includes("Permission")) {
      throw new Error(`You don't have permission to use this component. Make sure you have access to the team library containing this component.`);
    } else {
      throw new Error(`Error creating component instance: ${error.message}`);
    }
  }
}

async function exportNodeAsImage(params) {
  const { nodeId, scale = 1, format = "PNG" } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  console.log(`[exportNodeAsImage] Starting export for node ${nodeId}, scale: ${scale}, format: ${format}`);
  const startTime = Date.now();

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  console.log(`[exportNodeAsImage] Node found: ${node.name}, type: ${node.type}, size: ${node.width}x${node.height}`);

  if (!("exportAsync" in node)) {
    throw new Error(`Node does not support exporting: ${nodeId}`);
  }

  try {
    const settings = {
      format: format,
      constraint: { type: "SCALE", value: scale },
    };

    // Set up a timeout for large exports
    let timeoutId;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error(`Export timed out after 60s for node ${nodeId} (${node.name}, ${node.width}x${node.height})`));
      }, 60000); // 60 seconds timeout
    });

    const exportPromise = node.exportAsync(settings);

    const bytes = await Promise.race([exportPromise, timeoutPromise])
      .finally(() => {
        clearTimeout(timeoutId);
      });

    console.log(`[exportNodeAsImage] Export completed in ${Date.now() - startTime}ms, bytes: ${bytes.length}`);

    let mimeType;
    switch (format) {
      case "PNG":
        mimeType = "image/png";
        break;
      case "JPG":
        mimeType = "image/jpeg";
        break;
      case "SVG":
        mimeType = "image/svg+xml";
        break;
      case "PDF":
        mimeType = "application/pdf";
        break;
      default:
        mimeType = "application/octet-stream";
    }

    // Proper way to convert Uint8Array to base64
    const base64 = customBase64Encode(bytes);
    // const imageData = `data:${mimeType};base64,${base64}`;

    return {
      nodeId,
      format,
      scale,
      mimeType,
      imageData: base64,
    };
  } catch (error) {
    throw new Error(`Error exporting node as image: ${error.message}`);
  }
}
function customBase64Encode(bytes) {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let base64 = "";

  const byteLength = bytes.byteLength;
  const byteRemainder = byteLength % 3;
  const mainLength = byteLength - byteRemainder;

  let a, b, c, d;
  let chunk;

  // Main loop deals with bytes in chunks of 3
  for (let i = 0; i < mainLength; i = i + 3) {
    // Combine the three bytes into a single integer
    chunk = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];

    // Use bitmasks to extract 6-bit segments from the triplet
    a = (chunk & 16515072) >> 18; // 16515072 = (2^6 - 1) << 18
    b = (chunk & 258048) >> 12; // 258048 = (2^6 - 1) << 12
    c = (chunk & 4032) >> 6; // 4032 = (2^6 - 1) << 6
    d = chunk & 63; // 63 = 2^6 - 1

    // Convert the raw binary segments to the appropriate ASCII encoding
    base64 += chars[a] + chars[b] + chars[c] + chars[d];
  }

  // Deal with the remaining bytes and padding
  if (byteRemainder === 1) {
    chunk = bytes[mainLength];

    a = (chunk & 252) >> 2; // 252 = (2^6 - 1) << 2

    // Set the 4 least significant bits to zero
    b = (chunk & 3) << 4; // 3 = 2^2 - 1

    base64 += chars[a] + chars[b] + "==";
  } else if (byteRemainder === 2) {
    chunk = (bytes[mainLength] << 8) | bytes[mainLength + 1];

    a = (chunk & 64512) >> 10; // 64512 = (2^6 - 1) << 10
    b = (chunk & 1008) >> 4; // 1008 = (2^6 - 1) << 4

    // Set the 2 least significant bits to zero
    c = (chunk & 15) << 2; // 15 = 2^4 - 1

    base64 += chars[a] + chars[b] + chars[c] + "=";
  }

  return base64;
}

// Decode base64 string to Uint8Array (mirror of customBase64Encode)
function customBase64Decode(base64) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i++) {
    lookup[chars.charCodeAt(i)] = i;
  }

  // Remove padding and calculate output length
  let padding = 0;
  if (base64.length > 0 && base64[base64.length - 1] === "=") padding++;
  if (base64.length > 1 && base64[base64.length - 2] === "=") padding++;
  const byteLength = (base64.length * 3) / 4 - padding;
  const bytes = new Uint8Array(byteLength);

  let p = 0;
  for (let i = 0; i < base64.length; i += 4) {
    const a = lookup[base64.charCodeAt(i)];
    const b = lookup[base64.charCodeAt(i + 1)];
    const c = lookup[base64.charCodeAt(i + 2)];
    const d = lookup[base64.charCodeAt(i + 3)];

    bytes[p++] = (a << 2) | (b >> 4);
    if (p < byteLength) bytes[p++] = ((b & 15) << 4) | (c >> 2);
    if (p < byteLength) bytes[p++] = ((c & 3) << 6) | d;
  }

  return bytes;
}

async function setCornerRadius(params) {
  const { nodeId, radius, corners } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (radius === undefined) {
    throw new Error("Missing radius parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  // Check if node supports corner radius
  if (!("cornerRadius" in node)) {
    throw new Error(`Node does not support corner radius: ${nodeId}`);
  }

  // If corners array is provided, set individual corner radii
  if (corners && Array.isArray(corners) && corners.length === 4) {
    if ("topLeftRadius" in node) {
      // Node supports individual corner radii
      if (corners[0]) node.topLeftRadius = radius;
      if (corners[1]) node.topRightRadius = radius;
      if (corners[2]) node.bottomRightRadius = radius;
      if (corners[3]) node.bottomLeftRadius = radius;
    } else {
      // Node only supports uniform corner radius
      node.cornerRadius = radius;
    }
  } else {
    // Set uniform corner radius
    node.cornerRadius = radius;
  }

  return {
    id: node.id,
    name: node.name,
    cornerRadius: "cornerRadius" in node ? node.cornerRadius : undefined,
    topLeftRadius: "topLeftRadius" in node ? node.topLeftRadius : undefined,
    topRightRadius: "topRightRadius" in node ? node.topRightRadius : undefined,
    bottomRightRadius:
      "bottomRightRadius" in node ? node.bottomRightRadius : undefined,
    bottomLeftRadius:
      "bottomLeftRadius" in node ? node.bottomLeftRadius : undefined,
  };
}

async function setTextContent(params) {
  const { nodeId, text } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (text === undefined) {
    throw new Error("Missing text parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    if (node.fontName !== figma.mixed) {
      try {
        await loadFontCached(node.fontName);
      } catch (e) {
        // Fallback handled by setCharacters
      }
    }

    await setCharacters(node, text);

    return {
      id: node.id,
      name: node.name,
      characters: node.characters,
      fontName: node.fontName,
    };
  } catch (error) {
    throw new Error(`Error setting text content: ${error.message}`);
  }
}

// Initialize settings on load
(async function initializePlugin() {
  try {
    const savedSettings = await figma.clientStorage.getAsync("settings");
    if (savedSettings) {
      if (savedSettings.serverPort) {
        state.serverPort = savedSettings.serverPort;
      }
    }

    // Send initial settings to UI
    figma.ui.postMessage({
      type: "init-settings",
      settings: {
        serverPort: state.serverPort,
      },
    });
  } catch (error) {
    console.error("Error loading settings:", error);
  }
})();

function uniqBy(arr, predicate) {
  const cb = typeof predicate === "function" ? predicate : (o) => o[predicate];
  return [
    ...arr
      .reduce((map, item) => {
        const key = item === null || item === undefined ? item : cb(item);

        map.has(key) || map.set(key, item);

        return map;
      }, new Map())
      .values(),
  ];
}
const setCharacters = async (node, characters, options) => {
  const fallbackFont = (options && options.fallbackFont) || {
    family: "Inter",
    style: "Regular",
  };
  try {
    if (node.fontName === figma.mixed) {
      if (options && options.smartStrategy === "prevail") {
        const fontHashTree = {};
        for (let i = 1; i < node.characters.length; i++) {
          const charFont = node.getRangeFontName(i - 1, i);
          const key = `${charFont.family}::${charFont.style}`;
          fontHashTree[key] = fontHashTree[key] ? fontHashTree[key] + 1 : 1;
        }
        const prevailedTreeItem = Object.entries(fontHashTree).sort(
          (a, b) => b[1] - a[1]
        )[0];
        const [family, style] = prevailedTreeItem[0].split("::");
        const prevailedFont = {
          family,
          style,
        };
        await loadFontCached(prevailedFont);
        node.fontName = prevailedFont;
      } else if (options && options.smartStrategy === "strict") {
        return setCharactersWithStrictMatchFont(node, characters, fallbackFont);
      } else if (options && options.smartStrategy === "experimental") {
        return setCharactersWithSmartMatchFont(node, characters, fallbackFont);
      } else {
        const firstCharFont = node.getRangeFontName(0, 1);
        await loadFontCached(firstCharFont);
        node.fontName = firstCharFont;
      }
    } else {
      await loadFontCached({
        family: node.fontName.family,
        style: node.fontName.style,
      });
    }
  } catch (err) {
    console.warn(
      `Failed to load "${node.fontName["family"]} ${node.fontName["style"]}" font and replaced with fallback "${fallbackFont.family} ${fallbackFont.style}"`,
      err
    );
    await loadFontCached(fallbackFont);
    node.fontName = fallbackFont;
  }
  try {
    node.characters = characters;
    return true;
  } catch (err) {
    console.warn(`Failed to set characters. Skipped.`, err);
    return false;
  }
};

const setCharactersWithStrictMatchFont = async (
  node,
  characters,
  fallbackFont
) => {
  const fontHashTree = {};
  for (let i = 1; i < node.characters.length; i++) {
    const startIdx = i - 1;
    const startCharFont = node.getRangeFontName(startIdx, i);
    const startCharFontVal = `${startCharFont.family}::${startCharFont.style}`;
    while (i < node.characters.length) {
      i++;
      const charFont = node.getRangeFontName(i - 1, i);
      if (startCharFontVal !== `${charFont.family}::${charFont.style}`) {
        break;
      }
    }
    fontHashTree[`${startIdx}_${i}`] = startCharFontVal;
  }
  await loadFontCached(fallbackFont);
  node.fontName = fallbackFont;
  node.characters = characters;
  console.log(fontHashTree);
  await Promise.all(
    Object.keys(fontHashTree).map(async (range) => {
      console.log(range, fontHashTree[range]);
      const [start, end] = range.split("_");
      const [family, style] = fontHashTree[range].split("::");
      const matchedFont = {
        family,
        style,
      };
      await loadFontCached(matchedFont);
      return node.setRangeFontName(Number(start), Number(end), matchedFont);
    })
  );
  return true;
};

const getDelimiterPos = (str, delimiter, startIdx = 0, endIdx = str.length) => {
  const indices = [];
  let temp = startIdx;
  for (let i = 0; i < endIdx; i++) {
    if (
      str[i] === delimiter &&
      i + startIdx !== endIdx &&
      temp !== i + startIdx
    ) {
      indices.push([temp, i + startIdx]);
      temp = i + startIdx + 1;
    }
  }
  temp !== endIdx && indices.push([temp, endIdx]);
  return indices.filter(Boolean);
};

const buildLinearOrder = (node) => {
  const fontTree = [];
  const newLinesPos = getDelimiterPos(node.characters, "\n");
  newLinesPos.forEach(([newLinesRangeStart, newLinesRangeEnd], n) => {
    const newLinesRangeFont = node.getRangeFontName(
      newLinesRangeStart,
      newLinesRangeEnd
    );
    if (newLinesRangeFont === figma.mixed) {
      const spacesPos = getDelimiterPos(
        node.characters,
        " ",
        newLinesRangeStart,
        newLinesRangeEnd
      );
      spacesPos.forEach(([spacesRangeStart, spacesRangeEnd], s) => {
        const spacesRangeFont = node.getRangeFontName(
          spacesRangeStart,
          spacesRangeEnd
        );
        if (spacesRangeFont === figma.mixed) {
          const spacesRangeFont = node.getRangeFontName(
            spacesRangeStart,
            spacesRangeStart[0]
          );
          fontTree.push({
            start: spacesRangeStart,
            delimiter: " ",
            family: spacesRangeFont.family,
            style: spacesRangeFont.style,
          });
        } else {
          fontTree.push({
            start: spacesRangeStart,
            delimiter: " ",
            family: spacesRangeFont.family,
            style: spacesRangeFont.style,
          });
        }
      });
    } else {
      fontTree.push({
        start: newLinesRangeStart,
        delimiter: "\n",
        family: newLinesRangeFont.family,
        style: newLinesRangeFont.style,
      });
    }
  });
  return fontTree
    .sort((a, b) => +a.start - +b.start)
    .map(({ family, style, delimiter }) => ({ family, style, delimiter }));
};

const setCharactersWithSmartMatchFont = async (
  node,
  characters,
  fallbackFont
) => {
  const rangeTree = buildLinearOrder(node);
  const fontsToLoad = uniqBy(
    rangeTree,
    ({ family, style }) => `${family}::${style}`
  ).map(({ family, style }) => ({
    family,
    style,
  }));

  await Promise.all([...fontsToLoad, fallbackFont].map(figma.loadFontAsync));

  node.fontName = fallbackFont;
  node.characters = characters;

  let prevPos = 0;
  rangeTree.forEach(({ family, style, delimiter }) => {
    if (prevPos < node.characters.length) {
      const delimeterPos = node.characters.indexOf(delimiter, prevPos);
      const endPos =
        delimeterPos > prevPos ? delimeterPos : node.characters.length;
      const matchedFont = {
        family,
        style,
      };
      node.setRangeFontName(prevPos, endPos, matchedFont);
      prevPos = endPos + 1;
    }
  });
  return true;
};

// Add the cloneNode function implementation
async function cloneNode(params) {
  const { nodeId, x, y, parentId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  // Clone the node
  const clone = node.clone();

  // If x and y are provided, move the clone to that position
  if (x !== undefined && y !== undefined) {
    if (!("x" in clone) || !("y" in clone)) {
      throw new Error(`Cloned node does not support position: ${nodeId}`);
    }
    clone.x = x;
    clone.y = y;
  }

  // Add the clone to the target parent, or fall back to the original node's parent
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(clone);
  } else if (node.parent) {
    node.parent.appendChild(clone);
  } else {
    figma.currentPage.appendChild(clone);
  }

  return {
    id: clone.id,
    name: clone.name,
    x: "x" in clone ? clone.x : undefined,
    y: "y" in clone ? clone.y : undefined,
    width: "width" in clone ? clone.width : undefined,
    height: "height" in clone ? clone.height : undefined,
  };
}

async function scanTextNodes(params) {
  console.log(`Starting to scan text nodes from node ID: ${params.nodeId}`);
  const { nodeId, useChunking = true, chunkSize = 10, commandId = generateCommandId() } = params || {};

  const node = await getNodeByIdSafe(nodeId);

  if (!node) {
    console.error(`Node with ID ${nodeId} not found`);
    // Send error progress update
    sendProgressUpdate(
      commandId,
      'scan_text_nodes',
      'error',
      0,
      0,
      0,
      `Node with ID ${nodeId} not found`,
      { error: `Node not found: ${nodeId}` }
    );
    throw new Error(`Node with ID ${nodeId} not found`);
  }

  // If chunking is not enabled, use the original implementation
  if (!useChunking) {
    const textNodes = [];
    try {
      // Send started progress update
      sendProgressUpdate(
        commandId,
        'scan_text_nodes',
        'started',
        0,
        1, // Not known yet how many nodes there are
        0,
        `Starting scan of node "${node.name || nodeId}" without chunking`,
        null
      );

      await findTextNodes(node, [], 0, textNodes);

      // Send completed progress update
      sendProgressUpdate(
        commandId,
        'scan_text_nodes',
        'completed',
        100,
        textNodes.length,
        textNodes.length,
        `Scan complete. Found ${textNodes.length} text nodes.`,
        { textNodes }
      );

      return {
        success: true,
        message: `Scanned ${textNodes.length} text nodes.`,
        count: textNodes.length,
        textNodes: textNodes,
        commandId
      };
    } catch (error) {
      console.error("Error scanning text nodes:", error);

      // Send error progress update
      sendProgressUpdate(
        commandId,
        'scan_text_nodes',
        'error',
        0,
        0,
        0,
        `Error scanning text nodes: ${error.message}`,
        { error: error.message }
      );

      throw new Error(`Error scanning text nodes: ${error.message}`);
    }
  }

  // Chunked implementation
  console.log(`Using chunked scanning with chunk size: ${chunkSize}`);

  // First, collect all nodes to process (without processing them yet)
  const nodesToProcess = [];

  // Send started progress update
  sendProgressUpdate(
    commandId,
    'scan_text_nodes',
    'started',
    0,
    0, // Not known yet how many nodes there are
    0,
    `Starting chunked scan of node "${node.name || nodeId}"`,
    { chunkSize }
  );

  await collectNodesToProcess(node, [], 0, nodesToProcess);

  const totalNodes = nodesToProcess.length;
  console.log(`Found ${totalNodes} total nodes to process`);

  // Calculate number of chunks needed
  const totalChunks = Math.ceil(totalNodes / chunkSize);
  console.log(`Will process in ${totalChunks} chunks`);

  // Send update after node collection
  sendProgressUpdate(
    commandId,
    'scan_text_nodes',
    'in_progress',
    5, // 5% progress for collection phase
    totalNodes,
    0,
    `Found ${totalNodes} nodes to scan. Will process in ${totalChunks} chunks.`,
    {
      totalNodes,
      totalChunks,
      chunkSize
    }
  );

  // Process nodes in chunks
  const allTextNodes = [];
  let processedNodes = 0;
  let chunksProcessed = 0;

  for (let i = 0; i < totalNodes; i += chunkSize) {
    const chunkEnd = Math.min(i + chunkSize, totalNodes);
    console.log(`Processing chunk ${chunksProcessed + 1}/${totalChunks} (nodes ${i} to ${chunkEnd - 1})`);

    // Send update before processing chunk
    sendProgressUpdate(
      commandId,
      'scan_text_nodes',
      'in_progress',
      Math.round(5 + ((chunksProcessed / totalChunks) * 90)), // 5-95% for processing
      totalNodes,
      processedNodes,
      `Processing chunk ${chunksProcessed + 1}/${totalChunks}`,
      {
        currentChunk: chunksProcessed + 1,
        totalChunks,
        textNodesFound: allTextNodes.length
      }
    );

    const chunkNodes = nodesToProcess.slice(i, chunkEnd);
    const chunkTextNodes = [];

    // Process each node in this chunk
    for (const nodeInfo of chunkNodes) {
      if (nodeInfo.node.type === "TEXT") {
        try {
          const textNodeInfo = await processTextNode(nodeInfo.node, nodeInfo.parentPath, nodeInfo.depth);
          if (textNodeInfo) {
            chunkTextNodes.push(textNodeInfo);
          }
        } catch (error) {
          console.error(`Error processing text node: ${error.message}`);
          // Continue with other nodes
        }
      }

      // Brief delay to allow UI updates and prevent freezing
      await delay(5);
    }

    // Add results from this chunk
    allTextNodes.push(...chunkTextNodes);
    processedNodes += chunkNodes.length;
    chunksProcessed++;

    // Send update after processing chunk
    sendProgressUpdate(
      commandId,
      'scan_text_nodes',
      'in_progress',
      Math.round(5 + ((chunksProcessed / totalChunks) * 90)), // 5-95% for processing
      totalNodes,
      processedNodes,
      `Processed chunk ${chunksProcessed}/${totalChunks}. Found ${allTextNodes.length} text nodes so far.`,
      {
        currentChunk: chunksProcessed,
        totalChunks,
        processedNodes,
        textNodesFound: allTextNodes.length,
        chunkResult: chunkTextNodes
      }
    );

    // Small delay between chunks to prevent UI freezing
    if (i + chunkSize < totalNodes) {
      await delay(50);
    }
  }

  // Send completed progress update
  sendProgressUpdate(
    commandId,
    'scan_text_nodes',
    'completed',
    100,
    totalNodes,
    processedNodes,
    `Scan complete. Found ${allTextNodes.length} text nodes.`,
    {
      textNodes: allTextNodes,
      processedNodes,
      chunks: chunksProcessed
    }
  );

  return {
    success: true,
    message: `Chunked scan complete. Found ${allTextNodes.length} text nodes.`,
    totalNodes: allTextNodes.length,
    processedNodes: processedNodes,
    chunks: chunksProcessed,
    textNodes: allTextNodes,
    commandId
  };
}

// Helper function to collect all nodes that need to be processed
async function collectNodesToProcess(node, parentPath = [], depth = 0, nodesToProcess = []) {
  // Skip invisible nodes
  if (node.visible === false) return;

  // Get the path to this node
  const nodePath = [...parentPath, node.name || `Unnamed ${node.type}`];

  // Add this node to the processing list
  nodesToProcess.push({
    node: node,
    parentPath: nodePath,
    depth: depth
  });

  // Recursively add children
  if ("children" in node) {
    for (const child of node.children) {
      await collectNodesToProcess(child, nodePath, depth + 1, nodesToProcess);
    }
  }
}

// Process a single text node
async function processTextNode(node, parentPath, depth) {
  if (node.type !== "TEXT") return null;

  try {
    // Safely extract font information
    let fontFamily = "";
    let fontStyle = "";

    if (node.fontName) {
      if (typeof node.fontName === "object") {
        if ("family" in node.fontName) fontFamily = node.fontName.family;
        if ("style" in node.fontName) fontStyle = node.fontName.style;
      }
    }

    // Create a safe representation of the text node
    const safeTextNode = {
      id: node.id,
      name: node.name || "Text",
      type: node.type,
      characters: node.characters,
      fontSize: typeof node.fontSize === "number" ? node.fontSize : 0,
      fontFamily: fontFamily,
      fontStyle: fontStyle,
      x: typeof node.x === "number" ? node.x : 0,
      y: typeof node.y === "number" ? node.y : 0,
      width: typeof node.width === "number" ? node.width : 0,
      height: typeof node.height === "number" ? node.height : 0,
      path: parentPath.join(" > "),
      depth: depth,
    };

    // Highlight the node briefly (optional visual feedback)
    try {
      const originalFills = JSON.parse(JSON.stringify(node.fills));
      node.fills = [
        {
          type: "SOLID",
          color: { r: 1, g: 0.5, b: 0 },
          opacity: 0.3,
        },
      ];

      // Brief delay for the highlight to be visible
      await delay(100);

      try {
        node.fills = originalFills;
      } catch (err) {
        console.error("Error resetting fills:", err);
      }
    } catch (highlightErr) {
      console.error("Error highlighting text node:", highlightErr);
      // Continue anyway, highlighting is just visual feedback
    }

    return safeTextNode;
  } catch (nodeErr) {
    console.error("Error processing text node:", nodeErr);
    return null;
  }
}

// A delay function that returns a promise
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Keep the original findTextNodes for backward compatibility
async function findTextNodes(node, parentPath = [], depth = 0, textNodes = []) {
  // Skip invisible nodes
  if (node.visible === false) return;

  // Get the path to this node including its name
  const nodePath = [...parentPath, node.name || `Unnamed ${node.type}`];

  if (node.type === "TEXT") {
    try {
      // Safely extract font information to avoid Symbol serialization issues
      let fontFamily = "";
      let fontStyle = "";

      if (node.fontName) {
        if (typeof node.fontName === "object") {
          if ("family" in node.fontName) fontFamily = node.fontName.family;
          if ("style" in node.fontName) fontStyle = node.fontName.style;
        }
      }

      // Create a safe representation of the text node with only serializable properties
      const safeTextNode = {
        id: node.id,
        name: node.name || "Text",
        type: node.type,
        characters: node.characters,
        fontSize: typeof node.fontSize === "number" ? node.fontSize : 0,
        fontFamily: fontFamily,
        fontStyle: fontStyle,
        x: typeof node.x === "number" ? node.x : 0,
        y: typeof node.y === "number" ? node.y : 0,
        width: typeof node.width === "number" ? node.width : 0,
        height: typeof node.height === "number" ? node.height : 0,
        path: nodePath.join(" > "),
        depth: depth,
      };

      // Only highlight the node if it's not being done via API
      try {
        // Safe way to create a temporary highlight without causing serialization issues
        const originalFills = JSON.parse(JSON.stringify(node.fills));
        node.fills = [
          {
            type: "SOLID",
            color: { r: 1, g: 0.5, b: 0 },
            opacity: 0.3,
          },
        ];

        // Promise-based delay instead of setTimeout
        await delay(500);

        try {
          node.fills = originalFills;
        } catch (err) {
          console.error("Error resetting fills:", err);
        }
      } catch (highlightErr) {
        console.error("Error highlighting text node:", highlightErr);
        // Continue anyway, highlighting is just visual feedback
      }

      textNodes.push(safeTextNode);
    } catch (nodeErr) {
      console.error("Error processing text node:", nodeErr);
      // Skip this node but continue with others
    }
  }

  // Recursively process children of container nodes
  if ("children" in node) {
    for (const child of node.children) {
      await findTextNodes(child, nodePath, depth + 1, textNodes);
    }
  }
}

// Replace text in a specific node
async function setMultipleTextContents(params) {
  const { nodeId, text } = params || {};
  const commandId = params.commandId || generateCommandId();

  if (!nodeId || !text || !Array.isArray(text)) {
    const errorMsg = "Missing required parameters: nodeId and text array";

    // Send error progress update
    sendProgressUpdate(
      commandId,
      'set_multiple_text_contents',
      'error',
      0,
      0,
      0,
      errorMsg,
      { error: errorMsg }
    );

    throw new Error(errorMsg);
  }

  console.log(
    `Starting text replacement for node: ${nodeId} with ${text.length} text replacements`
  );

  // Send started progress update
  sendProgressUpdate(
    commandId,
    'set_multiple_text_contents',
    'started',
    0,
    text.length,
    0,
    `Starting text replacement for ${text.length} nodes`,
    { totalReplacements: text.length }
  );

  // Define the results array and counters
  const results = [];
  let successCount = 0;
  let failureCount = 0;

  // Split text replacements into chunks of 5
  const CHUNK_SIZE = 5;
  const chunks = [];

  for (let i = 0; i < text.length; i += CHUNK_SIZE) {
    chunks.push(text.slice(i, i + CHUNK_SIZE));
  }

  console.log(`Split ${text.length} replacements into ${chunks.length} chunks`);

  // Send chunking info update
  sendProgressUpdate(
    commandId,
    'set_multiple_text_contents',
    'in_progress',
    5, // 5% progress for planning phase
    text.length,
    0,
    `Preparing to replace text in ${text.length} nodes using ${chunks.length} chunks`,
    {
      totalReplacements: text.length,
      chunks: chunks.length,
      chunkSize: CHUNK_SIZE
    }
  );

  // Process each chunk sequentially
  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
    const chunk = chunks[chunkIndex];
    console.log(`Processing chunk ${chunkIndex + 1}/${chunks.length} with ${chunk.length} replacements`);

    // Send chunk processing start update
    sendProgressUpdate(
      commandId,
      'set_multiple_text_contents',
      'in_progress',
      Math.round(5 + ((chunkIndex / chunks.length) * 90)), // 5-95% for processing
      text.length,
      successCount + failureCount,
      `Processing text replacements chunk ${chunkIndex + 1}/${chunks.length}`,
      {
        currentChunk: chunkIndex + 1,
        totalChunks: chunks.length,
        successCount,
        failureCount
      }
    );

    // Process replacements within a chunk in parallel
    const chunkPromises = chunk.map(async (replacement) => {
      if (!replacement.nodeId || replacement.text === undefined) {
        console.error(`Missing nodeId or text for replacement`);
        return {
          success: false,
          nodeId: replacement.nodeId || "unknown",
          error: "Missing nodeId or text in replacement entry"
        };
      }

      try {
        console.log(`Attempting to replace text in node: ${replacement.nodeId}`);

        // Get the text node to update (just to check it exists and get original text)
        const textNode = await getNodeByIdSafe(replacement.nodeId);

        if (!textNode) {
          console.error(`Text node not found: ${replacement.nodeId}`);
          return {
            success: false,
            nodeId: replacement.nodeId,
            error: `Node not found: ${replacement.nodeId}`
          };
        }

        if (textNode.type !== "TEXT") {
          console.error(`Node is not a text node: ${replacement.nodeId} (type: ${textNode.type})`);
          return {
            success: false,
            nodeId: replacement.nodeId,
            error: `Node is not a text node: ${replacement.nodeId} (type: ${textNode.type})`
          };
        }

        // Save original text for the result
        const originalText = textNode.characters;
        console.log(`Original text: "${originalText}"`);
        console.log(`Will translate to: "${replacement.text}"`);

        // Highlight the node before changing text
        let originalFills;
        try {
          // Save original fills for restoration later
          originalFills = JSON.parse(JSON.stringify(textNode.fills));
          // Apply highlight color (orange with 30% opacity)
          textNode.fills = [
            {
              type: "SOLID",
              color: { r: 1, g: 0.5, b: 0 },
              opacity: 0.3,
            },
          ];
        } catch (highlightErr) {
          console.error(`Error highlighting text node: ${highlightErr.message}`);
          // Continue anyway, highlighting is just visual feedback
        }

        // Use the existing setTextContent function to handle font loading and text setting
        await setTextContent({
          nodeId: replacement.nodeId,
          text: replacement.text
        });

        // Keep highlight for a moment after text change, then restore original fills
        if (originalFills) {
          try {
            // Use delay function for consistent timing
            await delay(500);
            textNode.fills = originalFills;
          } catch (restoreErr) {
            console.error(`Error restoring fills: ${restoreErr.message}`);
          }
        }

        console.log(`Successfully replaced text in node: ${replacement.nodeId}`);
        return {
          success: true,
          nodeId: replacement.nodeId,
          originalText: originalText,
          translatedText: replacement.text
        };
      } catch (error) {
        console.error(`Error replacing text in node ${replacement.nodeId}: ${error.message}`);
        return {
          success: false,
          nodeId: replacement.nodeId,
          error: `Error applying replacement: ${error.message}`
        };
      }
    });

    // Wait for all replacements in this chunk to complete
    const chunkResults = await Promise.all(chunkPromises);

    // Process results for this chunk
    chunkResults.forEach(result => {
      if (result.success) {
        successCount++;
      } else {
        failureCount++;
      }
      results.push(result);
    });

    // Send chunk processing complete update with partial results
    sendProgressUpdate(
      commandId,
      'set_multiple_text_contents',
      'in_progress',
      Math.round(5 + (((chunkIndex + 1) / chunks.length) * 90)), // 5-95% for processing
      text.length,
      successCount + failureCount,
      `Completed chunk ${chunkIndex + 1}/${chunks.length}. ${successCount} successful, ${failureCount} failed so far.`,
      {
        currentChunk: chunkIndex + 1,
        totalChunks: chunks.length,
        successCount,
        failureCount,
        chunkResults: chunkResults
      }
    );

    // Add a small delay between chunks to avoid overloading Figma
    if (chunkIndex < chunks.length - 1) {
      console.log('Pausing between chunks to avoid overloading Figma...');
      await delay(1000); // 1 second delay between chunks
    }
  }

  console.log(
    `Replacement complete: ${successCount} successful, ${failureCount} failed`
  );

  // Send completed progress update
  sendProgressUpdate(
    commandId,
    'set_multiple_text_contents',
    'completed',
    100,
    text.length,
    successCount + failureCount,
    `Text replacement complete: ${successCount} successful, ${failureCount} failed`,
    {
      totalReplacements: text.length,
      replacementsApplied: successCount,
      replacementsFailed: failureCount,
      completedInChunks: chunks.length,
      results: results
    }
  );

  return {
    success: successCount > 0,
    nodeId: nodeId,
    replacementsApplied: successCount,
    replacementsFailed: failureCount,
    totalReplacements: text.length,
    results: results,
    completedInChunks: chunks.length,
    commandId
  };
}

// Function to generate simple UUIDs for command IDs
function generateCommandId() {
  return 'cmd_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

async function setAutoLayout(params) {
  const {
    nodeId,
    layoutMode,
    paddingTop,
    paddingBottom,
    paddingLeft,
    paddingRight,
    itemSpacing,
    primaryAxisAlignItems,
    counterAxisAlignItems,
    layoutWrap,
    strokesIncludedInLayout
  } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (!layoutMode) {
    throw new Error("Missing layoutMode parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  // Check if the node is a frame or group
  if (!("layoutMode" in node)) {
    throw new Error(`Node does not support auto layout: ${nodeId}`);
  }

  // Configure layout mode
  if (layoutMode === "NONE") {
    node.layoutMode = "NONE";
  } else {
    // Set auto layout properties
    node.layoutMode = layoutMode;

    // Configure padding if provided
    if (paddingTop !== undefined) node.paddingTop = paddingTop;
    if (paddingBottom !== undefined) node.paddingBottom = paddingBottom;
    if (paddingLeft !== undefined) node.paddingLeft = paddingLeft;
    if (paddingRight !== undefined) node.paddingRight = paddingRight;

    // Configure item spacing
    if (itemSpacing !== undefined) node.itemSpacing = itemSpacing;

    // Configure alignment
    if (primaryAxisAlignItems !== undefined) {
      node.primaryAxisAlignItems = primaryAxisAlignItems;
    }

    if (counterAxisAlignItems !== undefined) {
      node.counterAxisAlignItems = counterAxisAlignItems;
    }

    // Configure wrap
    if (layoutWrap !== undefined) {
      node.layoutWrap = layoutWrap;
    }

    // Configure stroke inclusion
    if (strokesIncludedInLayout !== undefined) {
      node.strokesIncludedInLayout = strokesIncludedInLayout;
    }
  }

  return {
    id: node.id,
    name: node.name,
    layoutMode: node.layoutMode,
    paddingTop: node.paddingTop,
    paddingBottom: node.paddingBottom,
    paddingLeft: node.paddingLeft,
    paddingRight: node.paddingRight,
    itemSpacing: node.itemSpacing,
    primaryAxisAlignItems: node.primaryAxisAlignItems,
    counterAxisAlignItems: node.counterAxisAlignItems,
    layoutWrap: node.layoutWrap,
    strokesIncludedInLayout: node.strokesIncludedInLayout
  };
}

// Nuevas funciones para propiedades de texto

async function setFontName(params) {
  const { nodeId, family, style } = params || {};
  if (!nodeId || !family) {
    throw new Error("Missing nodeId or font family");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    await loadFontCached({ family, style: style || "Regular" });
    node.fontName = { family, style: style || "Regular" };
    return {
      id: node.id,
      name: node.name,
      fontName: node.fontName
    };
  } catch (error) {
    throw new Error(`Error setting font name: ${error.message}`);
  }
}

async function setFontSize(params) {
  const { nodeId, fontSize } = params || {};
  if (!nodeId || fontSize === undefined) {
    throw new Error("Missing nodeId or fontSize");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    await loadFontCached(node.fontName);
    node.fontSize = fontSize;
    return {
      id: node.id,
      name: node.name,
      fontSize: node.fontSize
    };
  } catch (error) {
    throw new Error(`Error setting font size: ${error.message}`);
  }
}

async function setFontWeight(params) {
  const { nodeId, weight } = params || {};
  if (!nodeId || weight === undefined) {
    throw new Error("Missing nodeId or weight");
  }

  // Map weight to font style
  const getFontStyle = (weight) => {
    switch (weight) {
      case 100: return "Thin";
      case 200: return "Extra Light";
      case 300: return "Light";
      case 400: return "Regular";
      case 500: return "Medium";
      case 600: return "Semi Bold";
      case 700: return "Bold";
      case 800: return "Extra Bold";
      case 900: return "Black";
      default: return "Regular";
    }
  };

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    const family = node.fontName.family;
    const style = getFontStyle(weight);
    await loadFontCached({ family, style });
    node.fontName = { family, style };
    return {
      id: node.id,
      name: node.name,
      fontName: node.fontName,
      weight: weight
    };
  } catch (error) {
    throw new Error(`Error setting font weight: ${error.message}`);
  }
}

async function setLetterSpacing(params) {
  const { nodeId, letterSpacing, unit = "PIXELS" } = params || {};
  if (!nodeId || letterSpacing === undefined) {
    throw new Error("Missing nodeId or letterSpacing");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    await loadFontCached(node.fontName);
    node.letterSpacing = { value: letterSpacing, unit };
    return {
      id: node.id,
      name: node.name,
      letterSpacing: node.letterSpacing
    };
  } catch (error) {
    throw new Error(`Error setting letter spacing: ${error.message}`);
  }
}

async function setLineHeight(params) {
  const { nodeId, lineHeight, unit = "PIXELS" } = params || {};
  if (!nodeId || lineHeight === undefined) {
    throw new Error("Missing nodeId or lineHeight");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    await loadFontCached(node.fontName);
    node.lineHeight = { value: lineHeight, unit };
    return {
      id: node.id,
      name: node.name,
      lineHeight: node.lineHeight
    };
  } catch (error) {
    throw new Error(`Error setting line height: ${error.message}`);
  }
}

async function setParagraphSpacing(params) {
  const { nodeId, paragraphSpacing } = params || {};
  if (!nodeId || paragraphSpacing === undefined) {
    throw new Error("Missing nodeId or paragraphSpacing");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    await loadFontCached(node.fontName);
    node.paragraphSpacing = paragraphSpacing;
    return {
      id: node.id,
      name: node.name,
      paragraphSpacing: node.paragraphSpacing
    };
  } catch (error) {
    throw new Error(`Error setting paragraph spacing: ${error.message}`);
  }
}

async function setTextCase(params) {
  const { nodeId, textCase } = params || {};
  if (!nodeId || textCase === undefined) {
    throw new Error("Missing nodeId or textCase");
  }

  // Valid textCase values: "ORIGINAL", "UPPER", "LOWER", "TITLE"
  if (!["ORIGINAL", "UPPER", "LOWER", "TITLE"].includes(textCase)) {
    throw new Error("Invalid textCase value. Must be one of: ORIGINAL, UPPER, LOWER, TITLE");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    await loadFontCached(node.fontName);
    node.textCase = textCase;
    return {
      id: node.id,
      name: node.name,
      textCase: node.textCase
    };
  } catch (error) {
    throw new Error(`Error setting text case: ${error.message}`);
  }
}

async function setTextDecoration(params) {
  const { nodeId, textDecoration } = params || {};
  if (!nodeId || textDecoration === undefined) {
    throw new Error("Missing nodeId or textDecoration");
  }

  // Valid textDecoration values: "NONE", "UNDERLINE", "STRIKETHROUGH"
  if (!["NONE", "UNDERLINE", "STRIKETHROUGH"].includes(textDecoration)) {
    throw new Error("Invalid textDecoration value. Must be one of: NONE, UNDERLINE, STRIKETHROUGH");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    await loadFontCached(node.fontName);
    node.textDecoration = textDecoration;
    return {
      id: node.id,
      name: node.name,
      textDecoration: node.textDecoration
    };
  } catch (error) {
    throw new Error(`Error setting text decoration: ${error.message}`);
  }
}

async function setTextHyperlink(params) {
  const { nodeId, type, value, start, end, underline = true } = params || {};
  if (!nodeId || !type) {
    throw new Error("Missing nodeId or type");
  }

  if (!["URL", "NODE", "NONE"].includes(type)) {
    throw new Error("Invalid type value. Must be one of: URL, NODE, NONE");
  }

  if (type !== "NONE" && (!value || typeof value !== "string")) {
    throw new Error("Missing value for hyperlink type " + type);
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    if (node.fontName === figma.mixed) {
      const fonts = node.getRangeAllFontNames(0, node.characters.length);
      await Promise.all(fonts.map((f) => loadFontCached(f)));
    } else {
      await loadFontCached(node.fontName);
    }

    const target = type === "NONE" ? null : { type, value };

    if (start !== undefined && end !== undefined) {
      node.setRangeHyperlink(start, end, target);
      if (target && underline) {
        node.setRangeTextDecoration(start, end, "UNDERLINE");
      } else if (!target && underline === false) {
        node.setRangeTextDecoration(start, end, "NONE");
      }
    } else {
      node.hyperlink = target;
      if (target && underline) {
        node.textDecoration = "UNDERLINE";
      } else if (!target && underline === false) {
        node.textDecoration = "NONE";
      }
    }

    return {
      id: node.id,
      name: node.name,
      hyperlink: target,
      start,
      end
    };
  } catch (error) {
    throw new Error(`Error setting text hyperlink: ${error.message}`);
  }
}

async function setTextAlign(params) {
  const { nodeId, textAlignHorizontal, textAlignVertical } = params || {};
  if (!nodeId) {
    throw new Error("Missing nodeId");
  }

  const validHorizontal = ["LEFT", "CENTER", "RIGHT", "JUSTIFIED"];
  const validVertical = ["TOP", "CENTER", "BOTTOM"];

  if (textAlignHorizontal && !validHorizontal.includes(textAlignHorizontal)) {
    throw new Error("Invalid textAlignHorizontal value. Must be one of: LEFT, CENTER, RIGHT, JUSTIFIED");
  }

  if (textAlignVertical && !validVertical.includes(textAlignVertical)) {
    throw new Error("Invalid textAlignVertical value. Must be one of: TOP, CENTER, BOTTOM");
  }

  if (!textAlignHorizontal && !textAlignVertical) {
    throw new Error("Must provide textAlignHorizontal or textAlignVertical");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    await loadFontCached(node.fontName);
    if (textAlignHorizontal) {
      node.textAlignHorizontal = textAlignHorizontal;
    }
    if (textAlignVertical) {
      node.textAlignVertical = textAlignVertical;
    }
    return {
      id: node.id,
      name: node.name,
      textAlignHorizontal: node.textAlignHorizontal,
      textAlignVertical: node.textAlignVertical
    };
  } catch (error) {
    throw new Error(`Error setting text alignment: ${error.message}`);
  }
}

async function getStyledTextSegments(params) {
  const { nodeId, property } = params || {};
  if (!nodeId || !property) {
    throw new Error("Missing nodeId or property");
  }

  // Valid properties: "fillStyleId", "fontName", "fontSize", "textCase", 
  // "textDecoration", "textStyleId", "fills", "letterSpacing", "lineHeight", "fontWeight"
  const validProperties = [
    "fillStyleId", "fontName", "fontSize", "textCase",
    "textDecoration", "textStyleId", "fills", "letterSpacing",
    "lineHeight", "fontWeight"
  ];

  if (!validProperties.includes(property)) {
    throw new Error(`Invalid property. Must be one of: ${validProperties.join(", ")}`);
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "TEXT") {
    throw new Error(`Node is not a text node: ${nodeId}`);
  }

  try {
    const segments = node.getStyledTextSegments([property]);

    // Prepare segments data in a format safe for serialization
    const safeSegments = segments.map(segment => {
      const safeSegment = {
        characters: segment.characters,
        start: segment.start,
        end: segment.end
      };

      // Handle different property types for safe serialization
      if (property === "fontName") {
        if (segment[property] && typeof segment[property] === "object") {
          safeSegment[property] = {
            family: segment[property].family || "",
            style: segment[property].style || ""
          };
        } else {
          safeSegment[property] = { family: "", style: "" };
        }
      } else if (property === "letterSpacing" || property === "lineHeight") {
        // Handle spacing properties which have a value and unit
        if (segment[property] && typeof segment[property] === "object") {
          safeSegment[property] = {
            value: segment[property].value || 0,
            unit: segment[property].unit || "PIXELS"
          };
        } else {
          safeSegment[property] = { value: 0, unit: "PIXELS" };
        }
      } else if (property === "fills") {
        // Handle fills which can be complex
        safeSegment[property] = segment[property] ? JSON.parse(JSON.stringify(segment[property])) : [];
      } else {
        // Handle simple properties
        safeSegment[property] = segment[property];
      }

      return safeSegment;
    });

    return {
      id: node.id,
      name: node.name,
      property: property,
      segments: safeSegments
    };
  } catch (error) {
    throw new Error(`Error getting styled text segments: ${error.message}`);
  }
}

async function loadFontAsyncWrapper(params) {
  const { family, style = "Regular" } = params || {};
  if (!family) {
    throw new Error("Missing font family");
  }

  try {
    await loadFontCached({ family, style });
    return {
      success: true,
      family: family,
      style: style,
      message: `Successfully loaded ${family} ${style}`
    };
  } catch (error) {
    throw new Error(`Error loading font: ${error.message}`);
  }
}

async function getRemoteComponents() {
  try {
    // Check if figma.teamLibrary is available
    if (!figma.teamLibrary) {
      console.error("Error: figma.teamLibrary API is not available");
      throw new Error("The figma.teamLibrary API is not available in this context");
    }

    // Check if figma.teamLibrary.getAvailableComponentsAsync exists
    if (!figma.teamLibrary.getAvailableComponentsAsync) {
      console.error("Error: figma.teamLibrary.getAvailableComponentsAsync is not available");
      throw new Error("The getAvailableComponentsAsync method is not available");
    }

    console.log("Starting remote components retrieval...");

    // Set up a manual timeout to detect deadlocks
    let timeoutId;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("Internal timeout while retrieving remote components (45s)"));
      }, 45000); // 45 seconds internal timeout
    });

    // Execute the request with a manual timeout
    const fetchPromise = figma.teamLibrary.getAvailableComponentsAsync();

    // Use Promise.race to implement the timeout
    const teamComponents = await Promise.race([fetchPromise, timeoutPromise])
      .finally(() => {
        clearTimeout(timeoutId); // Clear the timeout
      });

    console.log(`Retrieved ${teamComponents.length} remote components`);

    return {
      success: true,
      count: teamComponents.length,
      components: teamComponents.map(component => ({
        key: component.key,
        name: component.name,
        description: component.description || "",
        libraryName: component.libraryName
      }))
    };
  } catch (error) {
    console.error(`Detailed error retrieving remote components: ${error.message || "Unknown error"}`);
    console.error(`Stack trace: ${error.stack || "Not available"}`);

    // Instead of returning an error object, throw an exception with the error message
    throw new Error(`Error retrieving remote components: ${error.message}`);
  }
}

// List Available Shaders Tool
async function listAvailableShaders(params) {
  const { type, importIds, importAll = false } = params || {};
  if (typeof figma === "undefined" || typeof figma.listAvailableShaders !== "function") {
    throw new Error(
      "Shader API (figma.listAvailableShaders) is not available in this Figma client or workspace."
    );
  }

  let shaders = (await figma.listAvailableShaders()) || [];
  if (type === "effect" || type === "fill") {
    shaders = shaders.filter((s) => s.type === type);
  }

  const importSet = new Set(Array.isArray(importIds) ? importIds : []);
  const results = [];
  for (const s of shaders) {
    let current = s;
    if (
      (importAll || importSet.has(s.id)) &&
      !s.imported &&
      typeof figma.importShaderById === "function"
    ) {
      current = await figma.importShaderById(s.id);
    }
    results.push({
      id: current.id,
      name: current.name,
      type: current.type,
      imported: Boolean(current.imported),
      propertyDefinitions: current.propertyDefinitions || null,
    });
  }

  return {
    count: results.length,
    shaders: results,
  };
}

// Shared Effect Normalizer (DROP_SHADOW, INNER_SHADOW, LAYER_BLUR, BACKGROUND_BLUR, GLASS, NOISE, TEXTURE, SHADER)
async function normalizeEffects(effects) {
  const validEffects = [];
  for (const effect of effects || []) {
    if (!effect || !effect.type) {
      throw new Error("Each effect must have a type property");
    }

    const visible = effect.visible !== undefined ? effect.visible : true;

    switch (effect.type) {
      case "DROP_SHADOW":
      case "INNER_SHADOW": {
        const shadowObj = {
          type: effect.type,
          color: effect.color
            ? {
                r: Number(effect.color.r ?? 0),
                g: Number(effect.color.g ?? 0),
                b: Number(effect.color.b ?? 0),
                a: effect.color.a !== undefined ? Number(effect.color.a) : 0.5,
              }
            : { r: 0, g: 0, b: 0, a: 0.5 },
          offset: effect.offset
            ? { x: Number(effect.offset.x ?? 0), y: Number(effect.offset.y ?? 0) }
            : { x: 0, y: 0 },
          radius: effect.radius !== undefined ? Number(effect.radius) : 5,
          spread: effect.spread !== undefined ? Number(effect.spread) : 0,
          visible,
          blendMode: effect.blendMode || "NORMAL",
        };
        if (effect.type === "DROP_SHADOW" && effect.showShadowBehindNode !== undefined) {
          shadowObj.showShadowBehindNode = Boolean(effect.showShadowBehindNode);
        }
        validEffects.push(shadowObj);
        break;
      }
      case "LAYER_BLUR":
      case "BACKGROUND_BLUR": {
        const blurObj = {
          type: effect.type,
          radius: effect.radius !== undefined ? Number(effect.radius) : 5,
          visible,
        };
        if (effect.blurType) blurObj.blurType = effect.blurType;
        if (effect.blurType === "PROGRESSIVE") {
          if (effect.startRadius !== undefined) blurObj.startRadius = Number(effect.startRadius);
          if (effect.startOffset) blurObj.startOffset = effect.startOffset;
          if (effect.endOffset) blurObj.endOffset = effect.endOffset;
        }
        validEffects.push(blurObj);
        break;
      }
      case "GLASS": {
        validEffects.push({
          type: "GLASS",
          visible,
          lightIntensity: effect.lightIntensity !== undefined ? Number(effect.lightIntensity) : 0.5,
          lightAngle: effect.lightAngle !== undefined ? Number(effect.lightAngle) : 45,
          refraction: effect.refraction !== undefined ? Number(effect.refraction) : 0.5,
          depth: effect.depth !== undefined ? Number(effect.depth) : 10,
          dispersion: effect.dispersion !== undefined ? Number(effect.dispersion) : 0.2,
          radius: effect.radius !== undefined ? Number(effect.radius) : 10,
        });
        break;
      }
      case "NOISE": {
        const noiseType = (effect.noiseType || "MONOTONE").toUpperCase();
        const noiseSizeVector = effect.noiseSizeVector
          ? { x: Number(effect.noiseSizeVector.x), y: Number(effect.noiseSizeVector.y) }
          : undefined;
        const noiseSize = noiseSizeVector
          ? noiseSizeVector.x
          : effect.noiseSize !== undefined
          ? Number(effect.noiseSize)
          : 10;
        const noiseObj = {
          type: "NOISE",
          noiseType,
          visible,
          color: effect.color
            ? {
                r: Number(effect.color.r ?? 0),
                g: Number(effect.color.g ?? 0),
                b: Number(effect.color.b ?? 0),
                a: effect.color.a !== undefined ? Number(effect.color.a) : 0.25,
              }
            : { r: 0, g: 0, b: 0, a: 0.25 },
          blendMode: effect.blendMode || "NORMAL",
          noiseSize,
          density: effect.density !== undefined ? Number(effect.density) : 0.5,
        };
        if (noiseSizeVector) noiseObj.noiseSizeVector = noiseSizeVector;
        if (noiseType === "DUOTONE") {
          noiseObj.secondaryColor = effect.secondaryColor
            ? {
                r: Number(effect.secondaryColor.r ?? 1),
                g: Number(effect.secondaryColor.g ?? 1),
                b: Number(effect.secondaryColor.b ?? 1),
                a: effect.secondaryColor.a !== undefined ? Number(effect.secondaryColor.a) : 0.25,
              }
            : { r: 1, g: 1, b: 1, a: 0.25 };
        }
        if (noiseType === "MULTITONE") {
          noiseObj.opacity = effect.opacity !== undefined ? Number(effect.opacity) : 0.5;
        }
        validEffects.push(noiseObj);
        break;
      }
      case "TEXTURE": {
        const noiseSizeVector = effect.noiseSizeVector
          ? { x: Number(effect.noiseSizeVector.x), y: Number(effect.noiseSizeVector.y) }
          : undefined;
        const noiseSize = noiseSizeVector
          ? noiseSizeVector.x
          : effect.noiseSize !== undefined
          ? Number(effect.noiseSize)
          : 10;
        const texObj = {
          type: "TEXTURE",
          visible,
          noiseSize,
          radius: effect.radius !== undefined ? Number(effect.radius) : 4,
          clipToShape: effect.clipToShape !== undefined ? Boolean(effect.clipToShape) : true,
        };
        if (noiseSizeVector) texObj.noiseSizeVector = noiseSizeVector;
        validEffects.push(texObj);
        break;
      }
      case "SHADER": {
        if (!effect.id) {
          throw new Error("SHADER effect requires an id (use list_available_shaders to find shader IDs)");
        }
        let importedShader = null;
        if (typeof figma !== "undefined" && typeof figma.importShaderById === "function") {
          importedShader = await figma.importShaderById(effect.id);
        }
        const shaderObj = {
          type: "SHADER",
          visible,
          id: effect.id,
        };
        if (effect.properties && typeof effect.properties === "object") {
          const defs = (importedShader && importedShader.propertyDefinitions) || {};
          const nameToId = {};
          for (const [defId, def] of Object.entries(defs)) {
            if (def && def.name) {
              nameToId[String(def.name).toLowerCase()] = defId;
            }
          }
          const resolvedProps = {};
          for (const [key, val] of Object.entries(effect.properties)) {
            const targetId = defs[key] ? key : nameToId[key.toLowerCase()] || key;
            resolvedProps[targetId] = val;
          }
          shaderObj.properties = resolvedProps;
        }
        validEffects.push(shaderObj);
        break;
      }
      default:
        throw new Error(`Unsupported effect type: ${effect.type}`);
    }
  }
  return validEffects;
}

// Set Effects Tool
async function setEffects(params) {
  const { nodeId, effects } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (!effects || !Array.isArray(effects)) {
    throw new Error("Missing or invalid effects parameter. Must be an array.");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (!("effects" in node)) {
    throw new Error(`Node does not support effects: ${nodeId}`);
  }

  try {
    const validEffects = await normalizeEffects(effects);
    node.effects = validEffects;

    return {
      id: node.id,
      name: node.name,
      effects: node.effects
    };
  } catch (error) {
    throw new Error(`Error setting effects: ${error.message}`);
  }
}

// Set Effect Style ID Tool
async function setEffectStyleId(params) {
  const { nodeId, effectStyleId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (!effectStyleId) {
    throw new Error("Missing effectStyleId parameter");
  }

  try {
    // Set up a manual timeout to detect long operations
    let timeoutId;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("Timeout while setting effect style ID (20s). The operation took too long to complete."));
      }, 20000); // 20 seconds timeout
    });

    console.log(`Starting to set effect style ID ${effectStyleId} on node ${nodeId}...`);

    // Get node and validate in a promise
    const nodePromise = (async () => {
      const node = await getNodeByIdSafe(nodeId);
      if (!node) {
        throw new Error(`Node not found with ID: ${nodeId}`);
      }

      if (!("effectStyleId" in node)) {
        throw new Error(`Node with ID ${nodeId} does not support effect styles`);
      }

      // Try to validate the effect style exists before applying
      console.log(`Fetching effect styles to validate style ID: ${effectStyleId}`);
      const effectStyles = await figma.getLocalEffectStylesAsync();
      const foundStyle = effectStyles.find(style => style.id === effectStyleId || style.key === effectStyleId);

      if (!foundStyle) {
        throw new Error(`Effect style not found with ID: ${effectStyleId}. Available styles: ${effectStyles.length}`);
      }

      console.log(`Effect style found, applying to node...`);

      // Apply the effect style to the node (dynamic-page safe async setter)
      const actualStyleId = foundStyle.id;
      if (typeof node.setEffectStyleIdAsync === "function") {
        await node.setEffectStyleIdAsync(actualStyleId);
      } else {
        node.effectStyleId = actualStyleId;
      }

      return {
        id: node.id,
        name: node.name,
        effectStyleId: node.effectStyleId,
        appliedEffects: node.effects
      };
    })();

    // Race between the node operation and the timeout
    const result = await Promise.race([nodePromise, timeoutPromise])
      .finally(() => {
        // Clear the timeout to prevent memory leaks
        clearTimeout(timeoutId);
      });

    console.log(`Successfully set effect style ID on node ${nodeId}`);
    return result;
  } catch (error) {
    console.error(`Error setting effect style ID: ${error.message || "Unknown error"}`);
    console.error(`Stack trace: ${error.stack || "Not available"}`);

    // Proporcionar mensajes de error específicos para diferentes casos
    if (error.message.includes("timeout") || error.message.includes("Timeout")) {
      throw new Error(`The operation timed out after 8 seconds. This could happen with complex nodes or effects. Try with a simpler node or effect style.`);
    } else if (error.message.includes("not found") && error.message.includes("Node")) {
      throw new Error(`Node with ID "${nodeId}" not found. Make sure the node exists in the current document.`);
    } else if (error.message.includes("not found") && error.message.includes("style")) {
      throw new Error(`Effect style with ID "${effectStyleId}" not found. Make sure the style exists in your local styles.`);
    } else if (error.message.includes("does not support")) {
      throw new Error(`The selected node type does not support effect styles. Only certain node types like frames, components, and instances can have effect styles.`);
    } else {
      throw new Error(`Error setting effect style ID: ${error.message}`);
    }
  }
}

// Set Text Style ID Tool
async function setTextStyleId(params) {
  const { nodeId, textStyleId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (!textStyleId) {
    throw new Error("Missing textStyleId parameter");
  }

  try {
    // Set up a manual timeout to detect long operations
    let timeoutId;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("Timeout while setting text style ID (8s). The operation took too long to complete."));
      }, 8000); // 8 seconds timeout
    });

    console.log(`Starting to set text style ID ${textStyleId} on node ${nodeId}...`);

    // Get node and validate in a promise
    const nodePromise = (async () => {
      const node = await getNodeByIdSafe(nodeId);
      if (!node) {
        throw new Error(`Node not found with ID: ${nodeId}`);
      }

      if (node.type !== "TEXT") {
        throw new Error(`Node with ID ${nodeId} is not a text node (type: ${node.type})`);
      }

      // Try to validate the text style exists before applying
      console.log(`Fetching text styles to validate style ID: ${textStyleId}`);
      const textStyles = await figma.getLocalTextStylesAsync();
      // Look for the style by ID or by Key (LLMs often pass the key which is a cleaner hex string)
      const foundStyle = textStyles.find(style => style.id === textStyleId || style.key === textStyleId);

      if (!foundStyle) {
        throw new Error(`Text style with ID "${textStyleId}" not found. Make sure the style exists in your local styles.`);
      }

      // Ensure we use the full Figma ID for applying the style
      const actualStyleId = foundStyle.id;

      console.log(`Text style "${foundStyle.name}" found, applying to node...`);

      // Load the font from the style before applying
      await loadFontCached(foundStyle.fontName);

      // Apply the text style to the node
      await node.setTextStyleIdAsync(actualStyleId);

      return {
        id: node.id,
        name: node.name,
        textStyleId: node.textStyleId,
        styleName: foundStyle.name
      };
    })();

    // Race between the node operation and the timeout
    const result = await Promise.race([nodePromise, timeoutPromise])
      .finally(() => {
        // Clear the timeout to prevent memory leaks
        clearTimeout(timeoutId);
      });

    console.log(`Successfully set text style ID on node ${nodeId}`);
    return result;
  } catch (error) {
    console.error(`Error setting text style ID: ${error.message || "Unknown error"}`);
    console.error(`Stack trace: ${error.stack || "Not available"}`);

    // Provide specific error messages for different cases
    if (error.message.includes("timeout") || error.message.includes("Timeout")) {
      throw new Error(`The operation timed out after 8 seconds. This could happen with complex nodes. Try with a simpler node.`);
    } else if (error.message.includes("not found") && error.message.includes("Node")) {
      throw new Error(`Node with ID "${nodeId}" not found. Make sure the node exists in the current document.`);
    } else if (error.message.includes("not found") && error.message.includes("style")) {
      throw new Error(`Text style with ID "${textStyleId}" not found. Make sure the style exists in your local styles.`);
    } else if (error.message.includes("not a text node")) {
      throw new Error(`The selected node is not a text node. Only text nodes can have text styles applied.`);
    } else {
      throw new Error(`Error setting text style ID: ${error.message}`);
    }
  }
}

// Function to group nodes
async function groupNodes(params) {
  const { nodeIds, name } = params || {};

  if (!nodeIds || !Array.isArray(nodeIds) || nodeIds.length < 2) {
    throw new Error("Must provide at least two nodeIds to group");
  }

  try {
    // Get all nodes to be grouped
    const nodesToGroup = [];
    for (const nodeId of nodeIds) {
      const node = await getNodeByIdSafe(nodeId);
      if (!node) {
        throw new Error(`Node not found with ID: ${nodeId}`);
      }
      nodesToGroup.push(node);
    }

    // Verify that all nodes have the same parent
    const parent = nodesToGroup[0].parent;
    for (const node of nodesToGroup) {
      if (node.parent !== parent) {
        throw new Error("All nodes must have the same parent to be grouped");
      }
    }

    // Create a group and add the nodes to it
    const group = figma.group(nodesToGroup, parent);

    // Optionally set a name for the group
    if (name) {
      group.name = name;
    }

    return {
      id: group.id,
      name: group.name,
      type: group.type,
      children: group.children.map(child => ({ id: child.id, name: child.name, type: child.type }))
    };
  } catch (error) {
    throw new Error(`Error grouping nodes: ${error.message}`);
  }
}

// Function to ungroup nodes
async function ungroupNodes(params) {
  const { nodeId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  try {
    const node = await getNodeByIdSafe(nodeId);
    if (!node) {
      throw new Error(`Node not found with ID: ${nodeId}`);
    }

    // Verify that the node is a group or a frame
    if (node.type !== "GROUP" && node.type !== "FRAME") {
      throw new Error(`Node with ID ${nodeId} is not a GROUP or FRAME`);
    }

    // Get the parent and children before ungrouping
    const parent = node.parent;
    const children = [...node.children];

    // Ungroup the node
    const ungroupedItems = figma.ungroup(node);

    return {
      success: true,
      ungroupedCount: ungroupedItems.length,
      items: ungroupedItems.map(item => ({ id: item.id, name: item.name, type: item.type }))
    };
  } catch (error) {
    throw new Error(`Error ungrouping node: ${error.message}`);
  }
}

// Function to flatten nodes (e.g., boolean operations, convert to path)
async function flattenNode(params) {
  const { nodeId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  try {
    const node = await getNodeByIdSafe(nodeId);
    if (!node) {
      throw new Error(`Node not found with ID: ${nodeId}`);
    }

    // Check for specific node types that can be flattened
    const flattenableTypes = ["VECTOR", "BOOLEAN_OPERATION", "STAR", "POLYGON", "ELLIPSE", "RECTANGLE"];

    if (!flattenableTypes.includes(node.type)) {
      throw new Error(`Node with ID ${nodeId} and type ${node.type} cannot be flattened. Only vector-based nodes can be flattened.`);
    }

    // Verify the node has the flatten method before calling it
    if (typeof node.flatten !== 'function') {
      throw new Error(`Node with ID ${nodeId} does not support the flatten operation.`);
    }

    // Implement a timeout mechanism
    let timeoutId;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("Flatten operation timed out after 20 seconds. The node may be too complex."));
      }, 20000); // 20 seconds timeout
    });

    // Execute the flatten operation in a promise
    const flattenPromise = new Promise((resolve, reject) => {
      // Execute in the next tick to allow UI updates
      setTimeout(() => {
        try {
          console.log(`Starting flatten operation for node ID ${nodeId}...`);
          const flattened = node.flatten();
          console.log(`Flatten operation completed successfully for node ID ${nodeId}`);
          resolve(flattened);
        } catch (err) {
          console.error(`Error during flatten operation: ${err.message}`);
          reject(err);
        }
      }, 0);
    });

    // Race between the timeout and the operation
    const flattened = await Promise.race([flattenPromise, timeoutPromise])
      .finally(() => {
        // Clear the timeout to prevent memory leaks
        clearTimeout(timeoutId);
      });

    return {
      id: flattened.id,
      name: flattened.name,
      type: flattened.type
    };
  } catch (error) {
    console.error(`Error in flattenNode: ${error.message}`);
    if (error.message.includes("timed out")) {
      // Provide a more helpful message for timeout errors
      throw new Error(`The flatten operation timed out. This usually happens with complex nodes. Try simplifying the node first or breaking it into smaller parts.`);
    } else {
      throw new Error(`Error flattening node: ${error.message}`);
    }
  }
}

// Function to insert a child into a parent node
async function insertChild(params) {
  const { parentId, childId, index } = params || {};

  if (!parentId) {
    throw new Error("Missing parentId parameter");
  }

  if (!childId) {
    throw new Error("Missing childId parameter");
  }

  try {
    // Get the parent and child nodes
    const parent = await getNodeByIdSafe(parentId);
    if (!parent) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }

    const child = await getNodeByIdSafe(childId);
    if (!child) {
      throw new Error(`Child node not found with ID: ${childId}`);
    }

    // Check if the parent can have children
    if (!("appendChild" in parent)) {
      throw new Error(`Parent node with ID ${parentId} cannot have children`);
    }

    // Save child's current parent for proper handling
    const originalParent = child.parent;

    // Insert the child at the specified index or append it
    if (index !== undefined && index >= 0 && index <= parent.children.length) {
      parent.insertChild(index, child);
    } else {
      parent.appendChild(child);
    }

    // Verify that the insertion worked
    const newIndex = parent.children.indexOf(child);

    return {
      parentId: parent.id,
      childId: child.id,
      index: newIndex,
      success: newIndex !== -1,
      previousParentId: originalParent ? originalParent.id : null
    };
  } catch (error) {
    console.error(`Error inserting child: ${error.message}`, error);
    throw new Error(`Error inserting child: ${error.message}`);
  }
}

async function createEllipse(params) {
  const {
    x = 0,
    y = 0,
    width = 100,
    height = 100,
    name = "Ellipse",
    parentId,
    fillColor = { r: 0.8, g: 0.8, b: 0.8, a: 1 },
    strokeColor,
    strokeWeight
  } = params || {};

  // Create a new ellipse node
  const ellipse = figma.createEllipse();
  ellipse.name = name;

  // Position and size the ellipse
  ellipse.x = x;
  ellipse.y = y;
  ellipse.resize(width, height);

  // Set fill color if provided
  if (fillColor) {
    var fillPaint = safePaint(fillColor);
    if (fillPaint) ellipse.fills = [fillPaint];
  }

  // Set stroke color and weight if provided
  if (strokeColor) {
    var strokePaint = safePaint(strokeColor);
    if (strokePaint) ellipse.strokes = [strokePaint];
  }

  if (strokeWeight !== undefined) {
    ellipse.strokeWeight = strokeWeight;
  }

  // If parentId is provided, append to that node, otherwise append to current page
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(ellipse);
  } else {
    figma.currentPage.appendChild(ellipse);
  }

  return {
    id: ellipse.id,
    name: ellipse.name,
    type: ellipse.type,
    x: ellipse.x,
    y: ellipse.y,
    width: ellipse.width,
    height: ellipse.height
  };
}

async function createPolygon(params) {
  const {
    x = 0,
    y = 0,
    width = 100,
    height = 100,
    sides = 6,
    name = "Polygon",
    parentId,
    fillColor,
    strokeColor,
    strokeWeight
  } = params || {};

  // Create the polygon
  const polygon = figma.createPolygon();
  polygon.x = x;
  polygon.y = y;
  polygon.resize(width, height);
  polygon.name = name;

  // Set the number of sides
  if (sides >= 3) {
    polygon.pointCount = sides;
  }

  // Set fill color if provided
  if (fillColor) {
    var fillPaint = safePaint(fillColor);
    if (fillPaint) polygon.fills = [fillPaint];
  }

  // Set stroke color and weight if provided
  if (strokeColor) {
    var strokePaint = safePaint(strokeColor);
    if (strokePaint) polygon.strokes = [strokePaint];
  }

  if (strokeWeight !== undefined) {
    polygon.strokeWeight = strokeWeight;
  }

  // If parentId is provided, append to that node, otherwise append to current page
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(polygon);
  } else {
    figma.currentPage.appendChild(polygon);
  }

  return {
    id: polygon.id,
    name: polygon.name,
    type: polygon.type,
    x: polygon.x,
    y: polygon.y,
    width: polygon.width,
    height: polygon.height,
    pointCount: polygon.pointCount,
    fills: polygon.fills,
    strokes: polygon.strokes,
    strokeWeight: polygon.strokeWeight,
    parentId: polygon.parent ? polygon.parent.id : undefined,
  };
}

async function createStar(params) {
  const {
    x = 0,
    y = 0,
    width = 100,
    height = 100,
    points = 5,
    innerRadius = 0.5, // As a proportion of the outer radius
    name = "Star",
    parentId,
    fillColor,
    strokeColor,
    strokeWeight
  } = params || {};

  // Create the star
  const star = figma.createStar();
  star.x = x;
  star.y = y;
  star.resize(width, height);
  star.name = name;

  // Set the number of points
  if (points >= 3) {
    star.pointCount = points;
  }

  // Set the inner radius ratio
  if (innerRadius > 0 && innerRadius < 1) {
    star.innerRadius = innerRadius;
  }

  // Set fill color if provided
  if (fillColor) {
    var fillPaint = safePaint(fillColor);
    if (fillPaint) star.fills = [fillPaint];
  }

  // Set stroke color and weight if provided
  if (strokeColor) {
    var strokePaint = safePaint(strokeColor);
    if (strokePaint) star.strokes = [strokePaint];
  }

  if (strokeWeight !== undefined) {
    star.strokeWeight = strokeWeight;
  }

  // If parentId is provided, append to that node, otherwise append to current page
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(star);
  } else {
    figma.currentPage.appendChild(star);
  }

  return {
    id: star.id,
    name: star.name,
    type: star.type,
    x: star.x,
    y: star.y,
    width: star.width,
    height: star.height,
    pointCount: star.pointCount,
    innerRadius: star.innerRadius,
    fills: star.fills,
    strokes: star.strokes,
    strokeWeight: star.strokeWeight,
    parentId: star.parent ? star.parent.id : undefined,
  };
}

async function createVector(params) {
  const {
    x = 0,
    y = 0,
    width = 100,
    height = 100,
    name = "Vector",
    parentId,
    vectorPaths = [],
    fillColor,
    strokeColor,
    strokeWeight
  } = params || {};

  // Create the vector
  const vector = figma.createVector();
  vector.x = x;
  vector.y = y;
  vector.resize(width, height);
  vector.name = name;

  // Set vector paths if provided
  if (vectorPaths && vectorPaths.length > 0) {
    vector.vectorPaths = vectorPaths.map(path => {
      return {
        windingRule: path.windingRule || "EVENODD",
        data: path.data || ""
      };
    });
  }

  // Set fill color if provided
  if (fillColor) {
    const paintStyle = {
      type: "SOLID",
      color: {
        r: parseFloat(fillColor.r) || 0,
        g: parseFloat(fillColor.g) || 0,
        b: parseFloat(fillColor.b) || 0,
      },
      opacity: parseFloat(fillColor.a) || 1,
    };
    vector.fills = [paintStyle];
  }

  // Set stroke color and weight if provided
  if (strokeColor) {
    const strokeStyle = {
      type: "SOLID",
      color: {
        r: parseFloat(strokeColor.r) || 0,
        g: parseFloat(strokeColor.g) || 0,
        b: parseFloat(strokeColor.b) || 0,
      },
      opacity: parseFloat(strokeColor.a) || 1,
    };
    vector.strokes = [strokeStyle];
  }

  // Set stroke weight if provided
  if (strokeWeight !== undefined) {
    vector.strokeWeight = strokeWeight;
  }

  // If parentId is provided, append to that node, otherwise append to current page
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(vector);
  } else {
    figma.currentPage.appendChild(vector);
  }

  return {
    id: vector.id,
    name: vector.name,
    type: vector.type,
    x: vector.x,
    y: vector.y,
    width: vector.width,
    height: vector.height,
    vectorNetwork: vector.vectorNetwork,
    fills: vector.fills,
    strokes: vector.strokes,
    strokeWeight: vector.strokeWeight,
    parentId: vector.parent ? vector.parent.id : undefined,
  };
}

async function createLine(params) {
  const {
    x1 = 0,
    y1 = 0,
    x2 = 100,
    y2 = 0,
    name = "Line",
    parentId,
    strokeColor = { r: 0, g: 0, b: 0, a: 1 },
    strokeWeight = 1,
    strokeCap = "NONE" // Can be "NONE", "ROUND", "SQUARE", "ARROW_LINES", or "ARROW_EQUILATERAL"
  } = params || {};

  // Create a vector node to represent the line
  const line = figma.createVector();
  line.name = name;

  // Position the line at the starting point
  line.x = x1;
  line.y = y1;

  // Calculate the vector size
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  line.resize(width > 0 ? width : 1, height > 0 ? height : 1);

  // Create vector path data for a straight line
  // SVG path data format: M (move to) starting point, L (line to) ending point
  const dx = x2 - x1;
  const dy = y2 - y1;

  // Calculate relative endpoint coordinates in the vector's local coordinate system
  const endX = dx > 0 ? width : 0;
  const endY = dy > 0 ? height : 0;
  const startX = dx > 0 ? 0 : width;
  const startY = dy > 0 ? 0 : height;

  // Generate SVG path data for the line
  const pathData = `M ${startX} ${startY} L ${endX} ${endY}`;

  // Set vector paths
  line.vectorPaths = [{
    windingRule: "NONZERO",
    data: pathData
  }];

  // Set stroke color
  const strokeStyle = {
    type: "SOLID",
    color: {
      r: parseFloat(strokeColor.r) || 0,
      g: parseFloat(strokeColor.g) || 0,
      b: parseFloat(strokeColor.b) || 0,
    },
    opacity: parseFloat(strokeColor.a) || 1
  };
  line.strokes = [strokeStyle];

  // Set stroke weight
  line.strokeWeight = strokeWeight;

  // Set stroke cap style if supported
  if (["NONE", "ROUND", "SQUARE", "ARROW_LINES", "ARROW_EQUILATERAL"].includes(strokeCap)) {
    line.strokeCap = strokeCap;
  }

  // Set fill to none (transparent) as lines typically don't have fills
  line.fills = [];

  // If parentId is provided, append to that node, otherwise append to current page
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(line);
  } else {
    figma.currentPage.appendChild(line);
  }

  return {
    id: line.id,
    name: line.name,
    type: line.type,
    x: line.x,
    y: line.y,
    width: line.width,
    height: line.height,
    strokeWeight: line.strokeWeight,
    strokeCap: line.strokeCap,
    strokes: line.strokes,
    vectorPaths: line.vectorPaths,
    parentId: line.parent ? line.parent.id : undefined
  };
}

// Rename a node (frame, component, group, etc.)
async function renameNode(params) {
  const { nodeId, name } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (!name) {
    throw new Error("Missing name parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type === "DOCUMENT") {
    throw new Error("Cannot rename the document node");
  }

  const oldName = node.name;
  node.name = name;

  return {
    id: node.id,
    name: node.name,
    oldName: oldName,
    type: node.type
  };
}

// Create component from an existing node
async function createComponentFromNode(params) {
  const { nodeId, name, parentId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  // Check if the node can be converted to a component
  if (node.type === "DOCUMENT" || node.type === "PAGE") {
    throw new Error(`Cannot create component from ${node.type}`);
  }

  // If already a component, return its info
  if (node.type === "COMPONENT") {
    return {
      id: node.id,
      name: node.name,
      key: node.key,
      alreadyComponent: true
    };
  }

  let component;

  // For frames, groups, and other container nodes, we can use createComponentFromNode
  if ("createComponentFromNode" in figma && (node.type === "FRAME" || node.type === "GROUP" || node.type === "INSTANCE")) {
    // Use Figma's built-in createComponentFromNode API
    component = figma.createComponentFromNode(node);
  } else {
    // For other node types, we need a different approach
    // Create a new component and copy properties from the original node
    const parent = node.parent;
    const index = parent ? parent.children.indexOf(node) : 0;

    // Create frame first if it's not a frame-like node
    if (node.type === "RECTANGLE" || node.type === "ELLIPSE" || node.type === "POLYGON" ||
      node.type === "STAR" || node.type === "VECTOR" || node.type === "TEXT" || node.type === "LINE") {
      // Create a component and add the node as a child
      component = figma.createComponent();
      component.x = node.x;
      component.y = node.y;
      component.resize(node.width, node.height);

      // Clone the node and add it to the component
      const clone = node.clone();
      clone.x = 0;
      clone.y = 0;

      // If parentId is provided, append to that node, otherwise append to current page
      if (parentId) {
        const parentNode = await getNodeByIdSafe(parentId);
        if (!parentNode) {
          throw new Error(`Parent node not found with ID: ${parentId}`);
        }
        if (!("appendChild" in parentNode)) {
          throw new Error(`Parent node does not support children: ${parentId}`);
        }
        parentNode.appendChild(component);
      } else {
        figma.currentPage.appendChild(component);
      }
      component.appendChild(clone);

      // Add component to the same parent at the same position
      if (parent && "insertChild" in parent) {
        parent.insertChild(index, component);
      } else {
        figma.currentPage.appendChild(component);
      }

      // Remove the original node
      node.remove();
    } else if (node.type === "FRAME" || node.type === "GROUP") {
      // Fallback for frames/groups if createComponentFromNode is not available
      component = figma.createComponent();
      component.x = node.x;
      component.y = node.y;
      component.resize(node.width, node.height);

      // Copy children
      for (const child of [...node.children]) {
        component.appendChild(child);
      }

      // Copy visual properties if available
      if ("fills" in node && "fills" in component) {
        component.fills = node.fills;
      }
      if ("strokes" in node && "strokes" in component) {
        component.strokes = node.strokes;
      }
      if ("effects" in node && "effects" in component) {
        component.effects = node.effects;
      }
      if ("cornerRadius" in node && "cornerRadius" in component) {
        component.cornerRadius = node.cornerRadius;
      }

      // Add component to the same parent
      if (parent && "insertChild" in parent) {
        parent.insertChild(index, component);
      } else {
        figma.currentPage.appendChild(component);
      }

      // Remove the original node
      node.remove();
    } else {
      throw new Error(`Cannot create component from node type: ${node.type}`);
    }
  }

  // Set the name if provided
  if (name) {
    component.name = name;
  }

  return {
    id: component.id,
    name: component.name,
    key: component.key,
    width: component.width,
    height: component.height,
    x: component.x,
    y: component.y
  };
}

// Create component set from multiple components
async function createComponentSet(params) {
  const { componentIds, name } = params || {};

  if (!componentIds || !Array.isArray(componentIds) || componentIds.length === 0) {
    throw new Error("Missing or empty componentIds parameter");
  }

  const components = [];
  for (const id of componentIds) {
    const node = await getNodeByIdSafe(id);
    if (!node) {
      throw new Error(`Node not found with ID: ${id}`);
    }
    if (node.type !== "COMPONENT") {
      throw new Error(`Node with ID ${id} is not a component (type: ${node.type})`);
    }
    components.push(node);
  }

  // Determine parent container
  let container = figma.currentPage;
  if (params.parentId) {
    const parentNode = await getNodeByIdSafe(params.parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${params.parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${params.parentId}`);
    }
    container = parentNode;
  }

  // Combine components into a component set
  const componentSet = figma.combineAsVariants(components, container);

  if (name) {
    componentSet.name = name;
  }

  return {
    id: componentSet.id,
    name: componentSet.name,
    key: componentSet.key,
    variantCount: componentSet.children.length,
    width: componentSet.width,
    height: componentSet.height
  };
}

// Set variant properties of a component instance
async function setInstanceVariant(params) {
  const { nodeId, properties } = params || {};
  if (!nodeId) throw new Error("Missing nodeId parameter");
  if (!properties || typeof properties !== "object") throw new Error("Missing or invalid properties parameter");
  if (Object.keys(properties).length === 0) throw new Error("Properties object cannot be empty");

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);
  if (node.type !== "INSTANCE") throw new Error(`Node with ID ${nodeId} is not a component instance (type: ${node.type})`);
  if (!("setProperties" in node)) throw new Error(`Node does not support component properties`);

  // Resolve property names to internal keys if needed
  const resolvedProps = {};
  const existingProps = node.componentProperties || {};
  for (const [key, val] of Object.entries(properties)) {
    if (existingProps[key]) {
      resolvedProps[key] = val;
    } else {
      const match = Object.keys(existingProps).find(
        (k) => k.split("#")[0].toLowerCase() === key.toLowerCase()
      );
      if (match) {
        resolvedProps[match] = val;
      } else {
        resolvedProps[key] = val;
      }
    }
  }

  node.setProperties(resolvedProps);

  return {
    id: node.id,
    name: node.name,
    properties: node.componentProperties,
  };
}

// Create a new page
async function createPage(params) {
  const { name } = params || {};

  if (!name) {
    throw new Error("Missing name parameter");
  }

  const page = figma.createPage();
  page.name = name;

  return {
    id: page.id,
    name: page.name
  };
}

// Delete a page
async function deletePage(params) {
  const { pageId } = params || {};

  if (!pageId) {
    throw new Error("Missing pageId parameter");
  }

  // Cannot delete the only page or the current page if it's the only one
  if (figma.root.children.length <= 1) {
    throw new Error("Cannot delete the only page in the document");
  }

  const page = figma.root.children.find(p => p.id === pageId);
  if (!page) {
    throw new Error(`Page not found with ID: ${pageId}`);
  }

  const pageName = page.name;

  // If deleting current page, switch to another page first
  if (figma.currentPage.id === pageId) {
    const otherPage = figma.root.children.find(p => p.id !== pageId);
    if (otherPage) {
      await figma.setCurrentPageAsync(otherPage);
    }
  }

  page.remove();

  return {
    success: true,
    name: pageName
  };
}

// Rename a page
async function renamePage(params) {
  const { pageId, name } = params || {};

  if (!pageId) {
    throw new Error("Missing pageId parameter");
  }
  if (!name) {
    throw new Error("Missing name parameter");
  }

  const page = figma.root.children.find(p => p.id === pageId);
  if (!page) {
    throw new Error(`Page not found with ID: ${pageId}`);
  }

  const oldName = page.name;
  page.name = name;

  return {
    id: page.id,
    name: page.name,
    oldName: oldName
  };
}

// Get all pages in the document
async function getPages() {
  await figma.loadAllPagesAsync();

  return {
    pages: figma.root.children.map(page => ({
      id: page.id,
      name: page.name,
      childCount: page.children.length,
      isCurrent: page.id === figma.currentPage.id
    })),
    currentPageId: figma.currentPage.id
  };
}

// Set the current page
async function setCurrentPage(params) {
  const { pageId } = params || {};

  if (!pageId) {
    throw new Error("Missing pageId parameter");
  }

  const page = figma.root.children.find(p => p.id === pageId);
  if (!page) {
    throw new Error(`Page not found with ID: ${pageId}`);
  }

  await figma.setCurrentPageAsync(page);

  return {
    id: page.id,
    name: page.name
  };
}

// Helper function: base64 to Uint8Array decoder
function base64ToUint8Array(base64) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i++) {
    lookup[chars.charCodeAt(i)] = i;
  }

  const paddingLength = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const cleanBase64 = base64.replace(/[^A-Za-z0-9+/]/g, '');
  const len = cleanBase64.length;
  const byteLength = (len * 3 / 4) - paddingLength;
  const bytes = new Uint8Array(byteLength);

  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const encoded1 = lookup[cleanBase64.charCodeAt(i)];
    const encoded2 = lookup[cleanBase64.charCodeAt(i + 1)];
    const encoded3 = lookup[cleanBase64.charCodeAt(i + 2)];
    const encoded4 = lookup[cleanBase64.charCodeAt(i + 3)];

    bytes[p++] = (encoded1 << 2) | (encoded2 >> 4);
    if (i + 2 < len && cleanBase64[i + 2] !== '=') {
      bytes[p++] = ((encoded2 & 15) << 4) | (encoded3 >> 2);
    }
    if (i + 3 < len && cleanBase64[i + 3] !== '=') {
      bytes[p++] = ((encoded3 & 3) << 6) | encoded4;
    }
  }

  return bytes;
}

// Image manipulation commands

async function setImageFill(params) {
  try {
    const { nodeId, imageSource, sourceType, scaleMode } = params || {};

    if (!nodeId || !imageSource || !sourceType) {
      throw new Error("Missing required parameters: nodeId, imageSource, sourceType");
    }

    const node = await figma.getNodeByIdAsync(nodeId);
    if (!node) {
      throw new Error(`Node not found with ID: ${nodeId}`);
    }

    if (!("fills" in node)) {
      throw new Error(`Node type ${node.type} does not support fills`);
    }
    let image;

    if (sourceType === "url") {
      image = await figma.createImageAsync(imageSource);
    } else if (sourceType === "base64") {
      const imageBytes = base64ToUint8Array(imageSource);
      image = figma.createImage(imageBytes);
    } else {
      throw new Error(`Invalid sourceType: ${sourceType}. Must be 'url' or 'base64'`);
    }

    const imageSize = await image.getSizeAsync();
    if (imageSize.width > 4096 || imageSize.height > 4096) {
      throw new Error(`Image size ${imageSize.width}x${imageSize.height} exceeds Figma limit of 4096x4096`);
    }

    const imageFill = {
      type: "IMAGE",
      scaleMode: scaleMode || "FILL",
      imageHash: image.hash,
    };

    node.fills = [imageFill];

    return {
      name: node.name,
      scaleMode: imageFill.scaleMode,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    throw new Error(`Error setting image fill: ${errorMsg}`);
  }
}

async function getImageFromNode(params) {
  try {
    const { nodeId } = params || {};

    if (!nodeId) {
      throw new Error("Missing nodeId parameter");
    }
    const node = await figma.getNodeByIdAsync(nodeId);
    if (!node) {
      throw new Error(`Node not found with ID: ${nodeId}`);
    }

    if (!("fills" in node)) {
      throw new Error(`Node type ${node.type} does not support fills`);
    }

    const fills = Array.isArray(node.fills) ? node.fills : [];
    const imageFill = fills.find(fill => fill.type === "IMAGE");

    if (!imageFill) {
      return {
        name: node.name,
        hasImage: false,
      };
    }

    const image = figma.getImageByHash(imageFill.imageHash);
    const imageSize = image ? await image.getSizeAsync() : null;

    return {
      name: node.name,
      hasImage: true,
      imageHash: imageFill.imageHash,
      scaleMode: imageFill.scaleMode,
      imageSize: imageSize,
      rotation: imageFill.rotation || 0,
      filters: imageFill.filters || null,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    throw new Error(`Error getting image from node: ${errorMsg}`);
  }
}

async function replaceImageFill(params) {
  try {
    const { nodeId, newImageSource, sourceType, preserveTransform } = params || {};

    if (!nodeId || !newImageSource || !sourceType) {
      throw new Error("Missing required parameters: nodeId, newImageSource, sourceType");
    }

    const node = await figma.getNodeByIdAsync(nodeId);
    if (!node) {
      throw new Error(`Node not found with ID: ${nodeId}`);
    }

    if (!("fills" in node)) {
      throw new Error(`Node type ${node.type} does not support fills`);
    }

    const fills = Array.isArray(node.fills) ? node.fills : [];
    const imageFillIndex = fills.findIndex(fill => fill.type === "IMAGE");

    if (imageFillIndex === -1) {
      throw new Error(`Node does not have an existing image fill to replace`);
    }

    const existingImageFill = fills[imageFillIndex];
    let newImage;

    if (sourceType === "url") {
      newImage = await figma.createImageAsync(newImageSource);
    } else if (sourceType === "base64") {
      const imageBytes = base64ToUint8Array(newImageSource);
      newImage = figma.createImage(imageBytes);
    } else {
      throw new Error(`Invalid sourceType: ${sourceType}`);
    }

    const newImageFill = {
      type: "IMAGE",
      imageHash: newImage.hash,
    };

    if (preserveTransform !== false) {
      if (existingImageFill.scaleMode) newImageFill.scaleMode = existingImageFill.scaleMode;
      if (existingImageFill.imageTransform) newImageFill.imageTransform = existingImageFill.imageTransform;
      if (existingImageFill.rotation) newImageFill.rotation = existingImageFill.rotation;
      if (existingImageFill.scalingFactor) newImageFill.scalingFactor = existingImageFill.scalingFactor;
      if (existingImageFill.filters) newImageFill.filters = existingImageFill.filters;
    } else {
      newImageFill.scaleMode = "FILL";
    }

    const newFills = fills.slice();
    newFills[imageFillIndex] = newImageFill;
    node.fills = newFills;

    return {
      name: node.name,
      preserved: preserveTransform !== false,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    throw new Error(`Error replacing image fill: ${errorMsg}`);
  }
}

// COMMENTED OUT: getImageBytes - Issues pending investigation
// Known issues: 400 errors, inconsistent behavior (black images), file save path needs discussion
/*
async function getImageBytes(params) {
  try {
    const { imageHash, nodeId } = params || {};

    if (!imageHash && !nodeId) {
      throw new Error("Either imageHash or nodeId must be provided");
    }
    let image;

    if (imageHash) {
      image = figma.getImageByHash(imageHash);
      if (!image) {
        throw new Error(`Image not found with hash: ${imageHash}`);
      }
    } else {
      const node = await figma.getNodeByIdAsync(nodeId);
      if (!node) {
        throw new Error(`Node not found with ID: ${nodeId}`);
      }

      if (!("fills" in node)) {
        throw new Error(`Node type ${node.type} does not support fills`);
      }

      const fills = Array.isArray(node.fills) ? node.fills : [];
      const imageFill = fills.find(fill => fill.type === "IMAGE");

      if (!imageFill) {
        throw new Error(`Node does not have an image fill`);
      }

      image = figma.getImageByHash(imageFill.imageHash);
      if (!image) {
        throw new Error(`Image not found for node`);
      }
    }

    const bytes = await image.getBytesAsync();
    const base64 = customBase64Encode(bytes);

    return {
      imageData: base64,
      mimeType: "image/png",
      size: bytes.length,
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    throw new Error(`Error getting image bytes: ${errorMsg}`);
  }
}
*/

async function applyImageTransform(params) {
  try {
    const { nodeId, scaleMode, rotation, translateX, translateY, scale } = params || {};

    if (!nodeId) {
      throw new Error("Missing nodeId parameter");
    }
    const node = await figma.getNodeByIdAsync(nodeId);
    if (!node) {
      throw new Error(`Node not found with ID: ${nodeId}`);
    }

    if (!("fills" in node)) {
      throw new Error(`Node type ${node.type} does not support fills`);
    }

    const fills = Array.isArray(node.fills) ? node.fills : [];
    const imageFillIndex = fills.findIndex(fill => fill.type === "IMAGE");

    if (imageFillIndex === -1) {
      throw new Error(`Node does not have an image fill`);
    }

    const imageFill = Object.assign({}, fills[imageFillIndex]);
    const transformApplied = [];

    if (scaleMode !== undefined) {
      imageFill.scaleMode = scaleMode;
      transformApplied.push(`scaleMode: ${scaleMode}`);
    }

    if (rotation !== undefined) {
      if (![0, 90, 180, 270].includes(rotation)) {
        throw new Error("Rotation must be 0, 90, 180, or 270 degrees");
      }
      imageFill.rotation = rotation;
      transformApplied.push(`rotation: ${rotation}°`);
    }

    if (translateX !== undefined || translateY !== undefined || scale !== undefined) {
      const currentTransform = imageFill.imageTransform || [[1, 0, 0], [0, 1, 0]];
      const newTransform = [
        [currentTransform[0][0], currentTransform[0][1], currentTransform[0][2]],
        [currentTransform[1][0], currentTransform[1][1], currentTransform[1][2]]
      ];

      if (scale !== undefined) {
        newTransform[0][0] = scale;
        newTransform[1][1] = scale;
        transformApplied.push(`scale: ${scale}`);
      }

      if (translateX !== undefined) {
        newTransform[0][2] = translateX;
        transformApplied.push(`translateX: ${translateX}`);
      }

      if (translateY !== undefined) {
        newTransform[1][2] = translateY;
        transformApplied.push(`translateY: ${translateY}`);
      }

      imageFill.imageTransform = newTransform;
    }

    const newFills = fills.slice();
    newFills[imageFillIndex] = imageFill;
    node.fills = newFills;

    return {
      name: node.name,
      transformApplied: transformApplied.length > 0 ? transformApplied : ["no changes"],
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    throw new Error(`Error applying image transform: ${errorMsg}`);
  }
}

async function setImageFilters(params) {
  try {
    const nodeId = params.nodeId;
    const filters = params.filters;

    if (!nodeId || !filters) {
      throw new Error("Missing required parameters: nodeId, filters");
    }

    const node = await figma.getNodeByIdAsync(nodeId);
    if (!node) {
      throw new Error("Node not found with ID: " + nodeId);
    }

    if (!("fills" in node)) {
      throw new Error("Node type " + node.type + " does not support fills");
    }

    const fills = Array.isArray(node.fills) ? node.fills : [];
    const imageFillIndex = fills.findIndex(function(f) { return f.type === "IMAGE"; });

    if (imageFillIndex === -1) {
      throw new Error("Node does not have an image fill");
    }

    const imageFill = Object.assign({}, fills[imageFillIndex]);

    const currentFilters = imageFill.filters || {};
    const newFilters = Object.assign({}, currentFilters);

    if (filters.exposure !== undefined) newFilters.exposure = filters.exposure;
    if (filters.contrast !== undefined) newFilters.contrast = filters.contrast;
    if (filters.saturation !== undefined) newFilters.saturation = filters.saturation;
    if (filters.temperature !== undefined) newFilters.temperature = filters.temperature;
    if (filters.tint !== undefined) newFilters.tint = filters.tint;
    if (filters.highlights !== undefined) newFilters.highlights = filters.highlights;
    if (filters.shadows !== undefined) newFilters.shadows = filters.shadows;

    imageFill.filters = newFilters;

    const newFills = fills.slice();
    newFills[imageFillIndex] = imageFill;
    node.fills = newFills;

    return {
      name: node.name,
      appliedFilters: newFilters
    };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    throw new Error("Error setting image filters: " + errorMsg);
  }
}

// Rotate a node
async function rotateNode(params) {
  const { nodeId, angle, relative } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  if (angle === undefined) {
    throw new Error("Missing angle parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (!("rotation" in node)) {
    throw new Error(`Node type ${node.type} does not support rotation`);
  }

  if (relative) {
    node.rotation = node.rotation + angle;
  } else {
    node.rotation = angle;
  }

  return {
    id: node.id,
    name: node.name,
    rotation: node.rotation
  };
}

// Set node properties (visibility, lock, opacity)
async function setNodeProperties(params) {
  const { nodeId, visible, locked, opacity } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (visible !== undefined) {
    node.visible = visible;
  }

  if (locked !== undefined) {
    node.locked = locked;
  }

  if (opacity !== undefined) {
    if (!("opacity" in node)) {
      throw new Error(`Node type ${node.type} does not support opacity`);
    }
    node.opacity = opacity;
  }

  return {
    id: node.id,
    name: node.name,
    visible: node.visible,
    locked: node.locked,
    opacity: "opacity" in node ? node.opacity : undefined
  };
}

// Reorder node within its parent (z-order)
async function reorderNode(params) {
  const { nodeId, position, index } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  const parent = node.parent;
  if (!parent || !("children" in parent)) {
    throw new Error("Node has no parent container or parent does not support children");
  }

  const siblings = parent.children;
  const currentIndex = siblings.indexOf(node);

  let targetIndex;

  if (index !== undefined) {
    targetIndex = Math.max(0, Math.min(index, siblings.length - 1));
  } else if (position) {
    switch (position) {
      case "front":
        targetIndex = siblings.length - 1;
        break;
      case "back":
        targetIndex = 0;
        break;
      case "forward":
        targetIndex = Math.min(currentIndex + 1, siblings.length - 1);
        break;
      case "backward":
        targetIndex = Math.max(currentIndex - 1, 0);
        break;
      default:
        throw new Error(`Invalid position: ${position}. Use front, back, forward, or backward.`);
    }
  } else {
    throw new Error("Either position or index must be provided");
  }

  parent.insertChild(targetIndex, node);

  return {
    id: node.id,
    name: node.name,
    newIndex: targetIndex,
    parentChildCount: siblings.length
  };
}

// Duplicate a page
async function duplicatePage(params) {
  const { pageId, name } = params || {};

  if (!pageId) {
    throw new Error("Missing pageId parameter");
  }

  const page = figma.root.children.find(p => p.id === pageId);
  if (!page) {
    throw new Error(`Page not found with ID: ${pageId}`);
  }

  const originalName = page.name;
  const clonedPage = page.clone();

  if (name) {
    clonedPage.name = name;
  } else {
    clonedPage.name = `${originalName} (Copy)`;
  }

  return {
    id: clonedPage.id,
    name: clonedPage.name,
    originalName: originalName,
    childCount: clonedPage.children.length
  };
}

// Convert a group or shape to a frame
async function convertToFrame(params) {
  const { nodeId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "COMPONENT_SET") {
    throw new Error(`Node is already a ${node.type}. No conversion needed.`);
  }

  if (node.type === "PAGE" || node.type === "DOCUMENT") {
    throw new Error(`Cannot convert ${node.type} to a frame`);
  }

  const parent = node.parent;
  if (!parent || !("children" in parent)) {
    throw new Error("Node has no parent container");
  }

  const originalType = node.type;
  const originalName = node.name;
  const siblings = parent.children;
  const originalIndex = siblings.indexOf(node);

  // Create new frame
  const frame = figma.createFrame();
  frame.name = originalName;
  frame.x = node.x;
  frame.y = node.y;
  frame.resize(node.width, node.height);

  // Copy visual properties if available
  if ("fills" in node) frame.fills = JSON.parse(JSON.stringify(node.fills));
  if ("strokes" in node) frame.strokes = JSON.parse(JSON.stringify(node.strokes));
  if ("strokeWeight" in node) frame.strokeWeight = node.strokeWeight;
  if ("effects" in node) frame.effects = JSON.parse(JSON.stringify(node.effects));
  if ("cornerRadius" in node) frame.cornerRadius = node.cornerRadius;
  if ("opacity" in node) frame.opacity = node.opacity;
  if ("rotation" in node) frame.rotation = node.rotation;
  if ("clipsContent" in node) frame.clipsContent = node.clipsContent;

  // Transfer children if the node has them (e.g., groups)
  let childCount = 0;
  const isGroup = node.type === "GROUP";
  if ("children" in node) {
    const children = [...node.children];
    childCount = children.length;
    for (const child of children) {
      frame.appendChild(child);
    }
  }

  // Groups auto-delete when all children are moved out, so check if node still exists
  // Accessing .parent on a deleted node throws in Figma, so use try/catch
  let nodeStillExists = true;
  if (isGroup) {
    try {
      nodeStillExists = node.parent !== null;
    } catch (e) {
      nodeStillExists = false;
    }
  }

  // Insert frame at the correct position in parent
  // If the group was auto-deleted, originalIndex may be stale — recalculate
  const insertIndex = nodeStillExists ? originalIndex : Math.min(originalIndex, parent.children.length);
  parent.insertChild(insertIndex, frame);

  // Remove the original node if it still exists
  if (nodeStillExists) {
    try { node.remove(); } catch (e) { /* already removed */ }
  }

  return {
    id: frame.id,
    name: frame.name,
    originalType: originalType,
    childCount: childCount
  };
}

// Set gradient fill on a node
async function setGradient(params) {
  const { nodeId, type, stops, gradientTransform } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (!("fills" in node)) {
    throw new Error(`Node type ${node.type} does not support fills`);
  }

  if (!stops || !Array.isArray(stops) || stops.length < 2) {
    throw new Error("Gradient requires at least 2 color stops");
  }

  const gradientStops = stops.map(stop => ({
    position: stop.position,
    color: {
      r: stop.color.r,
      g: stop.color.g,
      b: stop.color.b,
      a: stop.color.a !== undefined ? stop.color.a : 1,
    },
  }));

  const gradientFill = {
    type: type,
    gradientStops: gradientStops,
    gradientTransform: gradientTransform || [[1, 0, 0], [0, 1, 0]],
  };

  node.fills = [gradientFill];

  return {
    id: node.id,
    name: node.name,
    fills: node.fills
  };
}

// Boolean operation (union, subtract, intersect, exclude)
async function booleanOperation(params) {
  const { nodeIds, operation, name } = params || {};

  if (!nodeIds || !Array.isArray(nodeIds) || nodeIds.length < 2) {
    throw new Error("At least 2 node IDs are required for boolean operations");
  }

  if (!operation) {
    throw new Error("Missing operation parameter");
  }

  // Resolve all nodes
  const nodes = [];
  for (const id of nodeIds) {
    const node = await getNodeByIdSafe(id);
    if (!node) {
      throw new Error(`Node not found with ID: ${id}`);
    }
    nodes.push(node);
  }

  // Validate all nodes share the same parent
  const parents = new Set(nodes.map(n => n.parent ? n.parent.id : null));
  if (parents.size > 1) {
    throw new Error(
      `All nodes must share the same parent. Found ${parents.size} different parents. ` +
      `Move nodes into the same frame before performing boolean operations.`
    );
  }

  const parent = nodes[0].parent;
  if (!parent) {
    throw new Error("Nodes have no parent container");
  }

  let result;
  switch (operation) {
    case "UNION":
      result = figma.union(nodes, parent);
      break;
    case "SUBTRACT":
      result = figma.subtract(nodes, parent);
      break;
    case "INTERSECT":
      result = figma.intersect(nodes, parent);
      break;
    case "EXCLUDE":
      result = figma.exclude(nodes, parent);
      break;
    default:
      throw new Error(`Invalid operation: ${operation}. Use UNION, SUBTRACT, INTERSECT, or EXCLUDE.`);
  }

  if (name) {
    result.name = name;
  }

  return {
    id: result.id,
    name: result.name,
    type: result.type
  };
}

// SVG sanitization - strip scripts, event handlers, external resources
function sanitizeSvg(svgString) {
  let clean = svgString;
  // Strip <script> tags
  clean = clean.replace(/<script[\s\S]*?<\/script>/gi, '');
  // Strip event handlers (onclick, onload, etc.) — separate regexes per quote type to handle mixed quotes
  clean = clean.replace(/\bon\w+\s*=\s*"[^"]*"/gi, '');
  clean = clean.replace(/\bon\w+\s*=\s*'[^']*'/gi, '');
  // Strip external resource references
  clean = clean.replace(/xlink:href\s*=\s*["']https?:\/\/[^"']*["']/gi, '');
  clean = clean.replace(/href\s*=\s*["']https?:\/\/[^"']*["']/gi, '');
  // Strip data URIs that could be injection vectors
  clean = clean.replace(/href\s*=\s*["']data:text\/html[^"']*["']/gi, '');
  return clean;
}

// Import SVG string as vector node
async function setSvg(params) {
  const { svgString, x, y, name, parentId } = params || {};

  if (!svgString) {
    throw new Error("Missing svgString parameter");
  }

  // Validate SVG content
  if (!svgString.includes('<svg') && !svgString.includes('<?xml')) {
    throw new Error("Invalid SVG: string must contain an <svg> element");
  }

  // Sanitize the SVG
  const cleanSvg = sanitizeSvg(svgString);

  const node = figma.createNodeFromSvg(cleanSvg);

  if (x !== undefined) node.x = x;
  if (y !== undefined) node.y = y;
  if (name) node.name = name;

  // If parentId is provided, move into that parent
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(node);
  }

  return {
    id: node.id,
    name: node.name,
    width: node.width,
    height: node.height,
    type: node.type
  };
}

// Export a node as SVG string
async function getSvg(params) {
  const { nodeId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (!("exportAsync" in node)) {
    throw new Error(`Node type ${node.type} does not support export`);
  }

  const svgString = await node.exportAsync({ format: "SVG_STRING" });

  return {
    svgString: svgString,
    name: node.name,
    id: node.id
  };
}

// Set image fill on a node from base64-encoded image data
async function setImage(params) {
  const { nodeId, imageData, scaleMode } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }
  if (!imageData) {
    throw new Error("Missing imageData parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }
  if (!("fills" in node)) {
    throw new Error(`Node type ${node.type} does not support fills`);
  }

  // Validate base64 charset
  if (!/^[A-Za-z0-9+/=]+$/.test(imageData)) {
    throw new Error("Invalid base64 encoding. Ensure the string contains only valid base64 characters (no data URI prefix).");
  }

  // Decode base64 to Uint8Array (atob is not available in Figma plugin sandbox)
  const bytes = customBase64Decode(imageData);

  // Check decoded size limit (5MB)
  if (bytes.length > 5 * 1024 * 1024) {
    throw new Error("Image exceeds 5MB limit. Use a smaller image or compress it first.");
  }

  // Create image in Figma and set as fill
  const image = figma.createImage(bytes);
  node.fills = [{
    type: "IMAGE",
    imageHash: image.hash,
    scaleMode: scaleMode || "FILL",
    visible: true,
    opacity: 1
  }];

  return {
    id: node.id,
    name: node.name,
    imageHash: image.hash,
    scaleMode: scaleMode || "FILL"
  };
}

// Set layout grids on a frame node
async function setGrid(params) {
  const { nodeId, grids } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }
  if (!grids || !Array.isArray(grids)) {
    throw new Error("Missing or invalid grids parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }
  if (!("layoutGrids" in node)) {
    throw new Error(`Node type ${node.type} does not support layout grids. Use a frame node.`);
  }

  const layoutGrids = grids.map(grid => {
    const layoutGrid = {
      pattern: grid.pattern,
      visible: grid.visible !== undefined ? grid.visible : true
    };

    // Ensure required fields have defaults per pattern type to prevent Figma from hanging
    if (grid.pattern === "GRID") {
      layoutGrid.sectionSize = grid.sectionSize !== undefined ? grid.sectionSize : 10;
    } else {
      // COLUMNS and ROWS: alignment determines the variant
      // STRETCH: uses count, gutterSize, offset (evenly divided)
      // MIN/CENTER/MAX: uses sectionSize, count, offset (fixed-size cells)
      layoutGrid.alignment = grid.alignment !== undefined ? grid.alignment : "STRETCH";

      if (layoutGrid.alignment === "STRETCH") {
        layoutGrid.count = grid.count !== undefined ? grid.count : 5;
        layoutGrid.gutterSize = grid.gutterSize !== undefined ? grid.gutterSize : 10;
        layoutGrid.offset = grid.offset !== undefined ? grid.offset : 0;
      } else {
        // MIN/CENTER/MAX: fixed-size cells
        layoutGrid.sectionSize = grid.sectionSize !== undefined ? grid.sectionSize : 10;
        layoutGrid.count = grid.count !== undefined ? grid.count : 1;
        layoutGrid.gutterSize = grid.gutterSize !== undefined ? grid.gutterSize : 0;
        layoutGrid.offset = grid.offset !== undefined ? grid.offset : 0;
      }
    }

    if (grid.color) {
      layoutGrid.color = {
        r: grid.color.r,
        g: grid.color.g,
        b: grid.color.b,
        a: grid.color.a !== undefined ? grid.color.a : 0.1
      };
    }

    return layoutGrid;
  });

  node.layoutGrids = layoutGrids;

  return {
    id: node.id,
    name: node.name,
    gridCount: layoutGrids.length
  };
}

// Get layout grids from a frame node
async function getGrid(params) {
  const { nodeId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }
  if (!("layoutGrids" in node)) {
    throw new Error(`Node type ${node.type} does not support layout grids. Use a frame node.`);
  }

  return {
    id: node.id,
    name: node.name,
    grids: node.layoutGrids.map(grid => ({
      pattern: grid.pattern,
      visible: grid.visible,
      sectionSize: grid.sectionSize,
      count: grid.count,
      gutterSize: grid.gutterSize,
      offset: grid.offset,
      alignment: grid.alignment,
      color: grid.color
    }))
  };
}

// Set guides on a page
async function setGuide(params) {
  const { pageId, guides } = params || {};

  if (!pageId) {
    throw new Error("Missing pageId parameter");
  }
  if (!guides || !Array.isArray(guides)) {
    throw new Error("Missing or invalid guides parameter");
  }

  const page = figma.root.children.find(p => p.id === pageId);
  if (!page) {
    throw new Error(`Page not found with ID: ${pageId}`);
  }

  page.guides = guides.map(guide => ({
    axis: guide.axis,
    offset: guide.offset
  }));

  return {
    id: page.id,
    name: page.name,
    guideCount: guides.length
  };
}

// Get guides from a page
async function getGuide(params) {
  const { pageId } = params || {};

  if (!pageId) {
    throw new Error("Missing pageId parameter");
  }

  const page = figma.root.children.find(p => p.id === pageId);
  if (!page) {
    throw new Error(`Page not found with ID: ${pageId}`);
  }

  return {
    id: page.id,
    name: page.name,
    guides: (page.guides || []).map(guide => ({
      axis: guide.axis,
      offset: guide.offset
    }))
  };
}

// Set annotation on a node (proposed API)
async function setAnnotation(params) {
  const { nodeId, label } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }
  if (!label) {
    throw new Error("Missing label parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  // Feature detection for annotations API
  if (!("annotations" in node)) {
    throw new Error(
      "Annotations API is not available on this node type (" + node.type + "). " +
      "Supported types: Frame, Rectangle, Ellipse, Text, Component, Instance, etc."
    );
  }

  // node.annotations is ReadonlyArray — must create a new array with deep copies
  // Strip labelMarkdown from copies since Figma auto-generates it from label
  // and rejects annotations that have both label + labelMarkdown
  const existing = node.annotations
    ? node.annotations.map(a => {
        const copy = JSON.parse(JSON.stringify(a));
        if (copy.label && copy.labelMarkdown) {
          delete copy.labelMarkdown;
        }
        return copy;
      })
    : [];
  existing.push({ label: label, properties: [] });
  node.annotations = existing;

  return {
    id: node.id,
    name: node.name,
    annotationCount: existing.length
  };
}

// Get annotations from a node (proposed API)
async function getAnnotation(params) {
  const { nodeId } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  // Feature detection for proposed API
  if (!("annotations" in node)) {
    throw new Error(
      "Annotations API is not available in this Figma version. " +
      "Please update Figma Desktop to the latest version. " +
      "This feature requires the proposed API (enableProposedApi: true in manifest)."
    );
  }

  return {
    id: node.id,
    name: node.name,
    annotations: node.annotations || []
  };
}

// Get all variable collections and their variables
async function getVariables() {
  // Check if Variables API is available
  if (!figma.variables) {
    throw new Error(
      "Variables API is not available. This feature requires Figma with Variables support. " +
      "Ensure enableProposedApi is true in the plugin manifest."
    );
  }

  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const result = [];

  for (const collection of collections) {
    const variables = [];
    for (const variableId of collection.variableIds) {
      const variable = await figma.variables.getVariableByIdAsync(variableId);
      if (variable) {
        variables.push({
          id: variable.id,
          name: variable.name,
          resolvedType: variable.resolvedType,
          valuesByMode: variable.valuesByMode
        });
      }
    }

    result.push({
      id: collection.id,
      name: collection.name,
      modes: collection.modes,
      variableIds: collection.variableIds,
      variables: variables
    });
  }

  return { collections: result };
}

// Create or update a variable
async function setVariable(params) {
  const { collectionId, collectionName, name, resolvedType, value, modeId } = params || {};

  if (!figma.variables) {
    throw new Error(
      "Variables API is not available. This feature requires Figma with Variables support."
    );
  }

  if (!name) {
    throw new Error("Missing name parameter");
  }
  if (!resolvedType) {
    throw new Error("Missing resolvedType parameter");
  }
  if (value === undefined || value === null) {
    throw new Error("Missing value parameter");
  }

  let collection;

  // Find or create collection
  if (collectionId) {
    collection = await figma.variables.getVariableCollectionByIdAsync(collectionId);
    if (!collection) {
      throw new Error(`Variable collection not found: ${collectionId}`);
    }
  } else if (collectionName) {
    // Search existing collections first
    const collections = await figma.variables.getLocalVariableCollectionsAsync();
    collection = collections.find(c => c.name === collectionName);
    if (!collection) {
      // Create new collection
      collection = figma.variables.createVariableCollection(collectionName);
    }
  } else {
    throw new Error("Either collectionId or collectionName must be provided");
  }

  // Handle deletion
  if (value === "__DELETE__" || params.delete) {
    for (const varId of collection.variableIds) {
      const v = await figma.variables.getVariableByIdAsync(varId);
      if (v && (v.name === name || v.id === params.variableId)) {
        const deletedName = v.name;
        v.remove();
        return {
          variableId: varId,
          variableName: deletedName,
          collectionId: collection.id,
          collectionName: collection.name,
          deleted: true
        };
      }
    }
    return {
      variableId: "",
      variableName: name,
      collectionId: collection.id,
      collectionName: collection.name,
      deleted: false,
      message: "Variable not found"
    };
  }

  // Find existing variable by oldName or name in collection, or create new one
  let variable = null;
  if (params.oldName) {
    for (const varId of collection.variableIds) {
      const v = await figma.variables.getVariableByIdAsync(varId);
      if (v && v.name === params.oldName) {
        variable = v;
        variable.name = name;
        break;
      }
    }
  }
  if (!variable) {
    for (const varId of collection.variableIds) {
      const v = await figma.variables.getVariableByIdAsync(varId);
      if (v && v.name === name) {
        variable = v;
        break;
      }
    }
  }

  if (!variable) {
    variable = figma.variables.createVariable(name, collection, resolvedType);
  }

  // Determine mode
  const targetModeId = modeId || collection.modes[0].modeId;

  // Attempt to parse value based on resolvedType if it's a string (MCP/WS serialization fix)
  let finalValue = value;
  if (typeof value === "string") {
    if (resolvedType === "FLOAT") {
      const parsed = parseFloat(value);
      if (!isNaN(parsed)) finalValue = parsed;
    } else if (resolvedType === "BOOLEAN") {
      if (value.toLowerCase() === "true") finalValue = true;
      if (value.toLowerCase() === "false") finalValue = false;
    } else if (resolvedType === "COLOR" || value.startsWith("{")) {
      try {
        // Try to parse JSON if it's a stringified object
        if (value.startsWith("{")) {
          finalValue = JSON.parse(value);
        }
      } catch (e) {
        // Fallback to original value if parsing fails
      }
    }
  }

  // Support VARIABLE_ALIAS
  const isAlias = typeof finalValue === "object" && finalValue !== null && finalValue.type === "VARIABLE_ALIAS";

  // Validate value type matches resolvedType
  if (!isAlias) {
    if (resolvedType === "COLOR") {
      if (typeof finalValue !== "object" || finalValue === null || finalValue.r === undefined) {
        throw new Error("Value does not match resolvedType. Expected COLOR object {r, g, b, a}, got " + typeof finalValue);
      }
    } else if (resolvedType === "FLOAT") {
      if (typeof finalValue !== "number") {
        throw new Error("Value does not match resolvedType. Expected FLOAT (number), got " + typeof finalValue);
      }
    } else if (resolvedType === "STRING") {
      if (typeof finalValue !== "string") {
        throw new Error("Value does not match resolvedType. Expected STRING, got " + typeof finalValue);
      }
    } else if (resolvedType === "BOOLEAN") {
      if (typeof finalValue !== "boolean") {
        throw new Error("Value does not match resolvedType. Expected BOOLEAN, got " + typeof finalValue);
      }
    }
  }

  // Set value for mode
  variable.setValueForMode(targetModeId, finalValue);

  return {
    variableId: variable.id,
    variableName: variable.name,
    collectionId: collection.id,
    collectionName: collection.name,
    resolvedType: variable.resolvedType,
    value: finalValue
  };
}

// Rename a variable in-place without changing its ID
async function renameVariable(params) {
  const { variableId, oldName, newName, collectionId } = params || {};
  let variable = null;
  if (variableId) {
    variable = await figma.variables.getVariableByIdAsync(variableId);
  } else if (oldName) {
    const collections = collectionId 
      ? [await figma.variables.getVariableCollectionByIdAsync(collectionId)] 
      : await figma.variables.getLocalVariableCollectionsAsync();
    for (const col of collections) {
      if (!col) continue;
      for (const varId of col.variableIds) {
        const v = await figma.variables.getVariableByIdAsync(varId);
        if (v && v.name === oldName) {
          variable = v;
          break;
        }
      }
      if (variable) break;
    }
  }
  if (variable && newName) {
    const prev = variable.name;
    variable.name = newName;
    return { success: true, variableId: variable.id, oldName: prev, newName: variable.name };
  }
  return { success: false, message: `Variable not found: ${oldName || variableId}` };
}

// Batch rename variables in-place without changing their IDs
async function batchRenameVariables(params) {
  const { renames } = params || {};
  let allVariables = [];
  try {
    allVariables = await figma.variables.getLocalVariablesAsync();
  } catch (e) {
    const collections = await figma.variables.getLocalVariableCollectionsAsync();
    for (const col of collections) {
      for (const varId of col.variableIds) {
        const v = await figma.variables.getVariableByIdAsync(varId);
        if (v) allVariables.push(v);
      }
    }
  }

  const varMap = new Map();
  for (const v of allVariables) {
    if (v) {
      varMap.set(v.id, v);
      varMap.set(v.name, v);
    }
  }

  const results = [];
  for (const item of (renames || [])) {
    const variable = (item.variableId ? varMap.get(item.variableId) : null) || varMap.get(item.oldName);
    if (variable && item.newName) {
      const prev = variable.name;
      variable.name = item.newName;
      results.push({ success: true, variableId: variable.id, oldName: prev, newName: variable.name });
    } else {
      results.push({ success: false, message: `Variable not found: ${item.oldName || item.variableId}` });
    }
  }
  return { success: true, count: results.length, results };
}

// Batch set text contents with automatic font loading and caching
async function batchSetTextContents(params) {
  const { updates } = params || {};
  const fontCache = new Set();
  const results = [];
  
  for (const item of (updates || [])) {
    const node = await getNodeByIdSafe(item.id);
    if (!node || node.type !== "TEXT") {
      results.push({ id: item.id, success: false, error: "Node not found or not TEXT" });
      continue;
    }
    try {
      if (node.fontName !== figma.mixed) {
        const fontKey = `${node.fontName.family}::${node.fontName.style}`;
        if (!fontCache.has(fontKey)) {
          await loadFontCached(node.fontName);
          fontCache.add(fontKey);
        }
      } else {
        const len = node.characters.length;
        for (let i = 0; i < len; i++) {
          const fn = node.getRangeFontName(i, i + 1);
          if (fn && fn !== figma.mixed) {
            const fontKey = `${fn.family}::${fn.style}`;
            if (!fontCache.has(fontKey)) {
              await loadFontCached(fn);
              fontCache.add(fontKey);
            }
          }
        }
      }
      node.characters = item.text;
      results.push({ id: item.id, success: true });
    } catch (e) {
      try {
        const fallback = { family: "Pretendard", style: "Regular" };
        await loadFontCached(fallback);
        node.fontName = fallback;
        node.characters = item.text;
        results.push({ id: item.id, success: true, fallback: true });
      } catch (err2) {
        results.push({ id: item.id, success: false, error: err2.message });
      }
    }
  }
  return { success: true, count: results.filter(r => r.success).length, total: results.length };
}

// Delete a variable
async function deleteVariable(params) {
  const { variableId, name, collectionId } = params || {};
  let variable = null;
  if (variableId) {
    variable = await figma.variables.getVariableByIdAsync(variableId);
  } else if (name) {
    const collections = collectionId 
      ? [await figma.variables.getVariableCollectionByIdAsync(collectionId)] 
      : await figma.variables.getLocalVariableCollectionsAsync();
    for (const col of collections) {
      if (!col) continue;
      for (const varId of col.variableIds) {
        const v = await figma.variables.getVariableByIdAsync(varId);
        if (v && v.name === name) {
          variable = v;
          break;
        }
      }
      if (variable) break;
    }
  }
  if (variable) {
    const vName = variable.name;
    variable.remove();
    return { success: true, deleted: vName };
  }
  return { success: false, message: "Variable not found" };
}

// Apply a variable binding to a node property
async function applyVariableToNode(params) {
  const { nodeId, variableId, field } = params || {};

  if (!figma.variables) {
    throw new Error(
      "Variables API is not available. This feature requires Figma with Variables support."
    );
  }

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }
  if (!variableId) {
    throw new Error("Missing variableId parameter");
  }
  if (!field) {
    throw new Error("Missing field parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  const variable = await figma.variables.getVariableByIdAsync(variableId);
  if (!variable) {
    throw new Error(`Variable not found with ID: ${variableId}`);
  }

  // Check if node is an INSTANCE and field matches a component property
  if (node.type === "INSTANCE" && "componentProperties" in node && node.componentProperties) {
    const propKey = Object.keys(node.componentProperties).find(
      k => k === field || k.split("#")[0] === field
    );
    if (propKey) {
      node.setProperties({ [propKey]: { type: "VARIABLE_ALIAS", id: variable.id } });
      return {
        nodeId: node.id,
        nodeName: node.name,
        variableId: variable.id,
        variableName: variable.name,
        field: propKey,
        type: "COMPONENT_PROPERTY"
      };
    }
  }

  // Apply the variable binding
  if (!("setBoundVariable" in node)) {
    throw new Error(`Node type ${node.type} does not support variable bindings`);
  }

  // Handle paint-level bindings (fills/N/color, strokes/N/color)
  const paintMatch = field.match(/^(fills|strokes)\/(\d+)\/color$/);
  if (paintMatch) {
    const paintProp = paintMatch[1];
    const paintIndex = parseInt(paintMatch[2], 10);

    if (!(paintProp in node)) {
      throw new Error(`Node does not have ${paintProp} property`);
    }
    const paints = [...node[paintProp]];
    if (paintIndex >= paints.length) {
      throw new Error(`${paintProp} index ${paintIndex} out of range (node has ${paints.length} ${paintProp})`);
    }
    const paint = Object.assign({}, paints[paintIndex]);
    paint.boundVariables = Object.assign({}, paint.boundVariables || {});
    paint.boundVariables.color = { type: "VARIABLE_ALIAS", id: variable.id };
    paints[paintIndex] = paint;
    node[paintProp] = paints;
  } else {
    node.setBoundVariable(field, variable);
  }

  return {
    nodeId: node.id,
    nodeName: node.name,
    variableId: variable.id,
    variableName: variable.name,
    field: field
  };
}

// Batch apply variable bindings to nodes
async function batchBindVariables(params) {
  const { bindings } = params || {};
  const varMap = new Map();
  const allVars = await figma.variables.getLocalVariablesAsync();
  for (const v of allVars) {
    if (v) {
      varMap.set(v.id, v);
      varMap.set(v.name, v);
    }
  }

  const results = [];
  for (const b of (bindings || [])) {
    const node = await getNodeByIdSafe(b.nodeId);
    if (!node) {
      results.push({ nodeId: b.nodeId, success: false, error: "Node not found" });
      continue;
    }
    const v = varMap.get(b.variableId) || varMap.get(b.variableName);
    if (!v) {
      results.push({ nodeId: b.nodeId, success: false, error: "Variable not found: " + (b.variableId || b.variableName) });
      continue;
    }
    try {
      if (node.type === "INSTANCE" && node.componentProperties) {
        const propKey = Object.keys(node.componentProperties).find(
          k => k === b.field || k.split("#")[0] === b.field
        );
        if (propKey) {
          node.setProperties({ [propKey]: { type: "VARIABLE_ALIAS", id: v.id } });
          results.push({ nodeId: b.nodeId, success: true, type: "COMPONENT_PROPERTY" });
          continue;
        }
      }
      if ("setBoundVariable" in node) {
        node.setBoundVariable(b.field || "characters", v);
        results.push({ nodeId: b.nodeId, success: true, type: "BOUND_VARIABLE" });
      } else {
        results.push({ nodeId: b.nodeId, success: false, error: "Node does not support setBoundVariable" });
      }
    } catch (e) {
      results.push({ nodeId: b.nodeId, success: false, error: e.message });
    }
  }
  return { success: true, count: results.filter(r => r.success).length, total: results.length, results };
}

// Switch variable mode on a node for a collection
async function switchVariableMode(params) {
  const { nodeId, collectionId, modeId } = params || {};

  if (!figma.variables) {
    throw new Error(
      "Variables API is not available. This feature requires Figma with Variables support."
    );
  }

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }
  if (!collectionId) {
    throw new Error("Missing collectionId parameter");
  }
  if (!modeId) {
    throw new Error("Missing modeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (!("setExplicitVariableModeForCollection" in node)) {
    throw new Error(`Node type ${node.type} does not support variable mode switching`);
  }

  const collection = await figma.variables.getVariableCollectionByIdAsync(collectionId);
  if (!collection) {
    throw new Error(`Variable collection not found: ${collectionId}`);
  }

  const mode = collection.modes.find(m => m.modeId === modeId);
  if (!mode) {
    throw new Error(`Mode not found with ID: ${modeId} in collection "${collection.name}"`);
  }

  node.setExplicitVariableModeForCollection(collection, mode.modeId);

  return {
    nodeId: node.id,
    nodeName: node.name,
    collectionId: collection.id,
    collectionName: collection.name,
    modeId: mode.modeId,
    modeName: mode.name
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// FigJam-specific command implementations
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Map a colour name to an RGBA fill paint object.
 * These match the default colour palette shown in FigJam.
 */
function stickyColorToFill(color) {
  // Values stored as arrays to avoid passing const-object references into
  // Figma's paint normaliser, which may try to extend the color object and
  // throw "object is not extensible" in the plugin sandbox.
  // Values sampled from native FigJam stickies via the plugin API.
  var palette = {
    yellow:  [1.000, 0.886, 0.600],
    pink:    [1.000, 0.659, 0.859],
    green:   [0.702, 0.937, 0.741],
    blue:    [0.659, 0.855, 1.000],
    purple:  [0.827, 0.741, 1.000],
    red:     [1.000, 0.686, 0.639],
    orange:  [1.000, 0.827, 0.659],
    teal:    [0.702, 0.957, 0.937],
    gray:    [0.902, 0.902, 0.902],
    white:   [1.000, 1.000, 1.000],
  };

  var rgb = palette[color] || palette["yellow"];
  // Always construct a fresh color object so Figma can freely extend it.
  return [{ type: "SOLID", color: { r: rgb[0], g: rgb[1], b: rgb[2] }, opacity: 1, visible: true, blendMode: "NORMAL" }];
}

/**
 * Collect all FigJam-specific nodes on the current page.
 * Walks the full node tree and returns stickies, connectors,
 * shapes-with-text, sections and stamps.
 */
async function getFigJamElements() {
  await loadPageCached(figma.currentPage);

  const figjamTypes = new Set(["STICKY", "CONNECTOR", "SHAPE_WITH_TEXT", "SECTION", "STAMP"]);
  const results = { stickies: [], connectors: [], shapesWithText: [], sections: [], stamps: [] };

  function walk(node) {
    if (figjamTypes.has(node.type)) {
      const base = { id: node.id, name: node.name, type: node.type, x: node.x, y: node.y };

      switch (node.type) {
        case "STICKY":
          results.stickies.push(Object.assign({}, base, {
            width: node.width,
            height: node.height,
            text: node.text ? node.text.characters : "",
            fills: node.fills,
            isWide: node.isWide,
            authorName: node.authorName,
          }));
          break;

        case "CONNECTOR":
          results.connectors.push(Object.assign({}, base, {
            connectorStart: node.connectorStart,
            connectorEnd: node.connectorEnd,
            connectorLineType: node.connectorLineType,
            connectorStartStrokeCap: node.connectorStartStrokeCap,
            connectorEndStrokeCap: node.connectorEndStrokeCap,
            strokeWeight: node.strokeWeight,
            strokes: node.strokes,
          }));
          break;

        case "SHAPE_WITH_TEXT":
          results.shapesWithText.push(Object.assign({}, base, {
            width: node.width,
            height: node.height,
            shapeType: node.shapeType,
            text: node.text ? node.text.characters : "",
            fills: node.fills,
          }));
          break;

        case "SECTION":
          results.sections.push(Object.assign({}, base, {
            width: node.width,
            height: node.height,
            fills: node.fills,
            childCount: "children" in node ? node.children.length : 0,
          }));
          break;

        case "STAMP":
          results.stamps.push(Object.assign({}, base, {
            width: node.width,
            height: node.height,
            authorName: node.authorName,
          }));
          break;
      }
    }

    // Recurse into children (sections, frames, groups, etc.)
    if ("children" in node) {
      for (const child of node.children) {
        walk(child);
      }
    }
  }

  for (const child of figma.currentPage.children) {
    walk(child);
  }

  return {
    pageId: figma.currentPage.id,
    pageName: figma.currentPage.name,
    totalElements:
      results.stickies.length +
      results.connectors.length +
      results.shapesWithText.length +
      results.sections.length +
      results.stamps.length,
    stickies: results.stickies,
    connectors: results.connectors,
    shapesWithText: results.shapesWithText,
    sections: results.sections,
    stamps: results.stamps,
  };
}

/**
 * Create a sticky note in FigJam.
 */
async function createSticky(params) {
  const {
    x = 0,
    y = 0,
    text = "",
    color = "yellow",
    isWide = false,
    name,
    parentId,
  } = params || {};

  if (!figma.createSticky) {
    throw new Error("createSticky is not available. This command requires a FigJam document.");
  }

  const sticky = figma.createSticky();
  // figma.createSticky() auto-appends to figma.currentPage — no explicit
  // appendChild needed for the default case.  If a specific parent was
  // requested, move the sticky into it (this re-parents, not double-appends).
  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error("Parent node not found with ID: " + parentId);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error("Parent node does not support children: " + parentId);
    }
    parentNode.appendChild(sticky);
  }

  try {
    sticky.x = x;
    sticky.y = y;
    try { sticky.isWide = isWide; } catch (e) { /* isWide may not be settable in all FigJam versions */ }
    if (name) { sticky.name = name; }
    try {
      // Prefer the native NodeColor API (uses FigJam's exact palette colours).
      // Fall back to manual fills if the property isn't settable.
      sticky.color = color.toUpperCase();
    } catch (e) {
      try {
        sticky.fills = stickyColorToFill(color);
      } catch (fillErr) {
        console.warn("create_sticky: could not apply color '" + color + "':", fillErr);
      }
    }
    if (text) {
      await loadFontCached(sticky.text.fontName);
      sticky.text.characters = text;
    }
  } catch (propErr) {
    throw new Error("create_sticky failed: " + propErr.message);
  }

  var resultFills;
  try { resultFills = sticky.fills; } catch (e) { resultFills = []; }

  return {
    id: sticky.id,
    name: sticky.name,
    type: sticky.type,
    x: sticky.x,
    y: sticky.y,
    width: sticky.width,
    height: sticky.height,
    text: sticky.text ? sticky.text.characters : "",
    isWide: sticky.isWide,
    fills: resultFills,
    parentId: sticky.parent ? sticky.parent.id : undefined,
  };
}

/**
 * Update the text on an existing sticky note.
 */
async function setStickyText(params) {
  const { nodeId, text } = params || {};

  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }
  if (text === undefined || text === null) {
    throw new Error("Missing text parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }
  if (node.type !== "STICKY") {
    throw new Error(`Node ${nodeId} is not a sticky note (type: ${node.type})`);
  }

  await loadFontCached(node.text.fontName);
  node.text.characters = text;

  return {
    id: node.id,
    name: node.name,
    type: node.type,
    text: node.text.characters,
  };
}

/**
 * Create a FigJam shape with text.
 */
async function createShapeWithText(params) {
  const {
    x = 0,
    y = 0,
    width = 200,
    height = 200,
    shapeType = "ROUNDED_RECTANGLE",
    text = "",
    fillColor,
    name,
    parentId,
  } = params || {};

  if (!figma.createShapeWithText) {
    throw new Error("createShapeWithText is not available. This command requires a FigJam document.");
  }

  const shape = figma.createShapeWithText();
  shape.x = x;
  shape.y = y;
  shape.resize(width, height);
  shape.shapeType = shapeType;

  if (name) {
    shape.name = name;
  }

  // Set fill color if provided
  if (fillColor) {
    shape.fills = [
      {
        type: "SOLID",
        color: {
          r: parseFloat(fillColor.r) || 0,
          g: parseFloat(fillColor.g) || 0,
          b: parseFloat(fillColor.b) || 0,
        },
        opacity: fillColor.a !== undefined ? parseFloat(fillColor.a) : 1,
      },
    ];
  }

  // Set text via the text sub-layer
  if (text) {
    await loadFontCached(shape.text.fontName);
    shape.text.characters = text;
  }

  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error(`Parent node does not support children: ${parentId}`);
    }
    parentNode.appendChild(shape);
  } else {
    figma.currentPage.appendChild(shape);
  }

  return {
    id: shape.id,
    name: shape.name,
    type: shape.type,
    shapeType: shape.shapeType,
    x: shape.x,
    y: shape.y,
    width: shape.width,
    height: shape.height,
    text: shape.text.characters,
    fills: shape.fills,
    parentId: shape.parent ? shape.parent.id : undefined,
  };
}

/**
 * Create a connector (arrow/line) between two nodes or canvas positions.
 *
 * The Figma plugin API requires connectorStart / connectorEnd to be one of:
 *   - { endpointNodeId, magnet } when connecting to an existing node
 *   - { position: { x, y } }   when connecting to a canvas position
 */
async function createConnector(params) {
  const {
    startNodeId,
    startX,
    startY,
    endNodeId,
    endX,
    endY,
    connectorLineType = "ELBOWED",
    startStrokeCap = "NONE",
    endStrokeCap = "ARROW",
    strokeColor,
    strokeWeight,
    name,
    parentId,
  } = params || {};

  if (!figma.createConnector) {
    throw new Error("createConnector is not available. This command requires a FigJam document.");
  }

  const connector = figma.createConnector();

  // ── Start endpoint ────────────────────────────────────────────────────────
  if (startNodeId) {
    const startNode = await getNodeByIdSafe(startNodeId);
    if (!startNode) {
      throw new Error(`Start node not found with ID: ${startNodeId}`);
    }
    connector.connectorStart = { endpointNodeId: startNodeId, magnet: "AUTO" };
  } else if (startX !== undefined && startY !== undefined) {
    connector.connectorStart = { position: { x: startX, y: startY } };
  } else {
    throw new Error("Either startNodeId or both startX and startY must be provided");
  }

  // ── End endpoint ──────────────────────────────────────────────────────────
  if (endNodeId) {
    const endNode = await getNodeByIdSafe(endNodeId);
    if (!endNode) {
      throw new Error(`End node not found with ID: ${endNodeId}`);
    }
    connector.connectorEnd = { endpointNodeId: endNodeId, magnet: "AUTO" };
  } else if (endX !== undefined && endY !== undefined) {
    connector.connectorEnd = { position: { x: endX, y: endY } };
  } else {
    throw new Error("Either endNodeId or both endX and endY must be provided");
  }

  connector.connectorLineType = connectorLineType;
  connector.connectorStartStrokeCap = startStrokeCap;
  connector.connectorEndStrokeCap = endStrokeCap;

  if (strokeColor) {
    connector.strokes = [
      {
        type: "SOLID",
        color: {
          r: parseFloat(strokeColor.r) || 0,
          g: parseFloat(strokeColor.g) || 0,
          b: parseFloat(strokeColor.b) || 0,
        },
        opacity: strokeColor.a !== undefined ? parseFloat(strokeColor.a) : 1,
      },
    ];
  }

  if (strokeWeight !== undefined) {
    connector.strokeWeight = strokeWeight;
  }

  if (name) {
    connector.name = name;
  }

  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error("Parent node not found with ID: " + parentId);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error("Parent node does not support children: " + parentId);
    }
    parentNode.appendChild(connector);
  } else {
    figma.currentPage.appendChild(connector);
  }

  return {
    id: connector.id,
    name: connector.name,
    type: connector.type,
    connectorStart: connector.connectorStart,
    connectorEnd: connector.connectorEnd,
    connectorLineType: connector.connectorLineType,
    connectorStartStrokeCap: connector.connectorStartStrokeCap,
    connectorEndStrokeCap: connector.connectorEndStrokeCap,
    strokeWeight: connector.strokeWeight,
    strokes: connector.strokes,
  };
}

/**
 * Create a FigJam section.
 */
async function createSection(params) {
  const {
    x = 0,
    y = 0,
    width = 800,
    height = 600,
    name = "Section",
    fillColor,
    parentId,
  } = params || {};

  if (!figma.createSection) {
    throw new Error("createSection is not available. This command requires a FigJam document.");
  }

  const section = figma.createSection();
  section.x = x;
  section.y = y;
  section.resizeWithoutConstraints(width, height);
  section.name = name;

  if (fillColor) {
    section.fills = [
      {
        type: "SOLID",
        color: {
          r: parseFloat(fillColor.r) || 0,
          g: parseFloat(fillColor.g) || 0,
          b: parseFloat(fillColor.b) || 0,
        },
        opacity: fillColor.a !== undefined ? parseFloat(fillColor.a) : 1,
      },
    ];
  }

  if (parentId) {
    const parentNode = await getNodeByIdSafe(parentId);
    if (!parentNode) {
      throw new Error("Parent node not found with ID: " + parentId);
    }
    if (!("appendChild" in parentNode)) {
      throw new Error("Parent node does not support children: " + parentId);
    }
    parentNode.appendChild(section);
  } else {
    figma.currentPage.appendChild(section);
  }

  return {
    id: section.id,
    name: section.name,
    type: section.type,
    x: section.x,
    y: section.y,
    width: section.width,
    height: section.height,
    fills: section.fills,
  };
}

// Set prototype reactions (interactions) on a node
async function setReactions(params) {
  if (!params || !params.nodeId) {
    throw new Error("Missing nodeId parameter");
  }
  if (!params.reactions || !Array.isArray(params.reactions)) {
    throw new Error("Missing or invalid reactions parameter");
  }

  const node = await getNodeByIdSafe(params.nodeId);
  if (!node) {
    throw new Error(`Node not found: ${params.nodeId}`);
  }

  // Set overlayPositionType on destination nodes for OVERLAY actions
  const overlayDebug = [];
  for (const r of params.reactions) {
    if (r.actions && Array.isArray(r.actions)) {
      for (const a of r.actions) {
        if (a.type === "NODE" && a.navigation === "OVERLAY" && a.destinationId) {
          try {
            const destNode = await figma.getNodeByIdAsync(a.destinationId);
            const info = { destId: a.destinationId, type: destNode ? destNode.type : "not found" };
            if (destNode) {
              // For instances, set overlay properties on the main component
              let targetNode = destNode;
              if (destNode.type === "INSTANCE") {
                const mainComp = await destNode.getMainComponentAsync();
                if (mainComp) {
                  targetNode = mainComp;
                  info.usingMainComponent = targetNode.id;
                }
              }
              info.targetType = targetNode.type;
              info.hasOverlayPositionType = "overlayPositionType" in targetNode;
              info.beforePositionType = targetNode.overlayPositionType;
              info.beforeBgInteraction = targetNode.overlayBackgroundInteraction;
              try {
                targetNode.overlayPositionType = a.overlayPositionType || "CENTER";
                info.afterPositionType = targetNode.overlayPositionType;
              } catch (e) {
                info.positionTypeError = e.message || String(e);
              }
              try {
                targetNode.overlayBackgroundInteraction = a.overlayBackgroundInteraction || "CLOSE_ON_CLICK_OUTSIDE";
                info.afterBgInteraction = targetNode.overlayBackgroundInteraction;
              } catch (e) {
                info.bgInteractionError = e.message || String(e);
              }
            }
            overlayDebug.push(info);
          } catch (e) {
            overlayDebug.push({ destId: a.destinationId, error: e.message || String(e) });
          }
        }
      }
    }
  }

  // Build reactions array for the Figma API
  const reactions = params.reactions.map((r) => {
    const reaction = {};

    // Set trigger
    if (r.trigger) {
      reaction.trigger = { type: r.trigger.type };
      if (r.trigger.delay !== undefined) {
        reaction.trigger.delay = r.trigger.delay;
      }
    }

    // Build transition object helper
    const buildTransition = (t) => {
      if (!t) return null;
      return {
        type: t.type || "DISSOLVE",
        easing: t.easing || { type: "EASE_IN_AND_OUT" },
        duration: t.duration !== undefined ? t.duration : 0.2,
      };
    };

    // Set actions - support both "actions" (array, new API) and "action" (single, old API)
    if (r.actions && Array.isArray(r.actions)) {
      const mappedActions = r.actions.map((a) => {
        if (a.type === "NODE") {
          const nav = a.navigation || "NAVIGATE";
          const nodeAction = {
            type: "NODE",
            destinationId: a.destinationId || null,
            navigation: nav,
            transition: buildTransition(a.transition),
            preserveScrollPosition: a.preserveScrollPosition || false,
            resetVideoPosition: a.resetVideoPosition || false,
            resetScrollPosition: a.resetScrollPosition || false,
            resetInteractiveComponents: a.resetInteractiveComponents || false,
          };
          if (nav === "OVERLAY" && a.overlayRelativePosition) {
            nodeAction.overlayRelativePosition = a.overlayRelativePosition;
          }
          return nodeAction;
        } else if (a.type === "BACK") {
          return { type: "BACK", transition: buildTransition(a.transition) };
        } else if (a.type === "CLOSE") {
          return { type: "CLOSE" };
        } else if (a.type === "URL") {
          return { type: "URL", url: a.url || "" };
        }
        return { type: a.type };
      });

      reaction.actions = mappedActions;
    }

    return reaction;
  });

  // Debug: log the exact reactions being set
  const debugJson = JSON.stringify(reactions, null, 2);
  console.log("setReactionsAsync input:", debugJson);

  try {
    await node.setReactionsAsync(reactions);
  } catch (e) {
    // Try with singular "action" format (older Figma API)
    try {
      const reactionsOldFormat = reactions.map((r) => ({
        trigger: r.trigger,
        action: r.actions ? r.actions[0] : r.action,
      }));
      await node.setReactionsAsync(reactionsOldFormat);
    } catch (e2) {
      const errStr = e ? (e.message || e.toString() || JSON.stringify(e)) : "unknown";
      const errStr2 = e2 ? (e2.message || e2.toString() || JSON.stringify(e2)) : "unknown";
      throw new Error(`setReactionsAsync failed.\nNew API error: ${errStr}\nOld API error: ${errStr2}\nInput: ${debugJson}`);
    }
  }

  // Verify what was actually set by reading back
  const actualReactions = node.reactions;
  const actualCount = actualReactions ? actualReactions.length : 0;
  const actualJson = JSON.stringify(actualReactions, null, 2);

  return {
    id: node.id,
    name: node.name,
    reactionsCount: reactions.length,
    actualReactionsCount: actualCount,
    sentToFigma: debugJson,
    readBackFromFigma: actualJson,
    overlayDebug: overlayDebug.length > 0 ? overlayDebug : undefined,
    message: `Set ${reactions.length} reaction(s) on node "${node.name}" (verified: ${actualCount} persisted)`,
  };
}

async function getReactions(params) {
  if (!params || !params.nodeId) {
    throw new Error("Missing nodeId parameter");
  }
  const node = await getNodeByIdSafe(params.nodeId);
  if (!node) {
    throw new Error(`Node not found: ${params.nodeId}`);
  }
  const reactions = node.reactions;
  return {
    id: node.id,
    name: node.name,
    type: node.type,
    reactionsCount: reactions ? reactions.length : 0,
    reactions: reactions ? JSON.parse(JSON.stringify(reactions)) : [],
  };
}

/**
 * Detach a component instance
 */
async function detachInstance(params) {
  const { nodeId } = params || {};
  if (!nodeId) {
    throw new Error("Missing nodeId parameter");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) {
    throw new Error(`Node not found with ID: ${nodeId}`);
  }

  if (node.type !== "INSTANCE") {
    throw new Error(`Node with ID ${nodeId} is not a component INSTANCE`);
  }

  const detachedFrame = node.detachInstance();

  return {
    success: true,
    frameId: detachedFrame.id,
    frameName: detachedFrame.name,
    frameType: detachedFrame.type,
  };
}

/**
 * Create a reusable text style in Figma
 */
async function createTextStyle(params) {
  const {
    name,
    fontFamily,
    fontStyle = "Regular",
    fontSize,
    letterSpacing,
    letterSpacingUnit = "PIXELS",
    lineHeight,
    lineHeightUnit = "PIXELS",
    textCase = "ORIGINAL",
    textDecoration = "NONE",
  } = params || {};

  const style = figma.createTextStyle();
  style.name = name;

  // Load and apply font
  await loadFontCached({ family: fontFamily, style: fontStyle });
  style.fontName = { family: fontFamily, style: fontStyle };
  style.fontSize = fontSize;

  if (letterSpacing !== undefined) {
    style.letterSpacing = { value: letterSpacing, unit: letterSpacingUnit };
  }

  if (lineHeight !== undefined) {
    if (lineHeightUnit === "AUTO") {
      style.lineHeight = { unit: "AUTO" };
    } else {
      style.lineHeight = { value: lineHeight, unit: lineHeightUnit };
    }
  }

  style.textCase = textCase;
  style.textDecoration = textDecoration;

  return { id: style.id, name: style.name, key: style.key };
}

/**
 * Create a reusable solid paint style in Figma
 */
async function createPaintStyle(params) {
  const { name, r, g, b, a = 1 } = params || {};

  const style = figma.createPaintStyle();
  style.name = name;
  style.paints = [
    {
      type: "SOLID",
      color: { r, g, b },
      opacity: a,
    },
  ];

  return { id: style.id, name: style.name, key: style.key };
}

/**
 * Create a reusable effect style in Figma
 */
async function createEffectStyle(params) {
  const { name, effects } = params || {};

  const style = figma.createEffectStyle();
  style.name = name;
  style.effects = await normalizeEffects(effects || []);

  return {
    id: style.id,
    name: style.name,
    key: style.key,
    effectCount: style.effects.length,
  };
}



/**
 * Add a component property (TEXT, BOOLEAN, INSTANCE_SWAP) to a Component or ComponentSet
 */
async function addComponentProperty(params) {
  const { nodeId, name, type = "TEXT", defaultValue, targetNodeId } = params || {};
  if (!nodeId) throw new Error("Missing nodeId parameter");
  if (!name) throw new Error("Missing name parameter");

  const validTypes = ["TEXT", "BOOLEAN", "INSTANCE_SWAP", "VARIANT"];
  const upperType = (type || "TEXT").toUpperCase();
  if (!validTypes.includes(upperType)) {
    throw new Error(`Invalid type: ${type}. Must be one of: ${validTypes.join(", ")}`);
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);
  if (node.type !== "COMPONENT" && node.type !== "COMPONENT_SET") {
    throw new Error(`Node ${nodeId} must be a COMPONENT or COMPONENT_SET (type: ${node.type})`);
  }

  let resolvedDefault = defaultValue;
  if (resolvedDefault === undefined) {
    if (upperType === "TEXT") resolvedDefault = "";
    else if (upperType === "BOOLEAN") resolvedDefault = true;
    else if (upperType === "INSTANCE_SWAP") resolvedDefault = "";
    else resolvedDefault = "Default";
  }

  // Find if already defined
  let propertyKey = null;
  const existingDefs = node.componentPropertyDefinitions || {};
  for (const [key] of Object.entries(existingDefs)) {
    const baseName = key.includes("#") ? key.split("#")[0] : key;
    if (baseName.toLowerCase() === name.toLowerCase()) {
      propertyKey = key;
      break;
    }
  }

  if (!propertyKey) {
    propertyKey = node.addComponentProperty(name, upperType, resolvedDefault);
  }

  // Bind to target layer(s) if provided
  const boundTargets = [];
  if (targetNodeId && propertyKey) {
    const targetIds = Array.isArray(targetNodeId)
      ? targetNodeId
      : String(targetNodeId).split(",").map((s) => s.trim()).filter(Boolean);

    let refKey = "characters";
    if (upperType === "BOOLEAN") refKey = "visible";
    else if (upperType === "INSTANCE_SWAP") refKey = "mainComponent";

    for (const tId of targetIds) {
      const target = await getNodeByIdSafe(tId);
      if (!target) continue;

      if (refKey === "characters" && target.type === "TEXT") {
        try {
          if (target.fontName && target.fontName !== figma.mixed) {
            await loadFontCached(target.fontName);
          }
        } catch (fontErr) {
          console.warn("Could not load font for target text node:", fontErr);
        }
      }

      target.componentPropertyReferences = {
        ...(target.componentPropertyReferences || {}),
        [refKey]: propertyKey,
      };
      boundTargets.push(target.id);
    }
  }

  return {
    success: true,
    nodeId: node.id,
    nodeName: node.name,
    propertyKey,
    name,
    type: upperType,
    defaultValue: resolvedDefault,
    boundTargets,
    componentPropertyDefinitions: node.componentPropertyDefinitions,
  };
}

/**
 * Bind an existing component property to a child node (e.g. text characters, visibility, mainComponent)
 */
async function bindComponentProperty(params) {
  const { nodeId, propertyKey, propertyType = "characters" } = params || {};
  if (!nodeId) throw new Error("Missing nodeId parameter");
  if (!propertyKey) throw new Error("Missing propertyKey parameter");

  const targetNode = await getNodeByIdSafe(nodeId);
  if (!targetNode) throw new Error(`Node not found with ID: ${nodeId}`);

  const validTypes = ["characters", "visible", "mainComponent"];
  if (!validTypes.includes(propertyType)) {
    throw new Error(`Invalid propertyType: ${propertyType}. Must be one of: ${validTypes.join(", ")}`);
  }

  if (propertyType === "characters" && targetNode.type === "TEXT") {
    try {
      if (targetNode.fontName && targetNode.fontName !== figma.mixed) {
        await loadFontCached(targetNode.fontName);
      }
    } catch (fontErr) {
      console.warn("Could not load font for text node:", fontErr);
    }
  }

  targetNode.componentPropertyReferences = {
    ...(targetNode.componentPropertyReferences || {}),
    [propertyType]: propertyKey,
  };

  return {
    success: true,
    nodeId: targetNode.id,
    nodeName: targetNode.name,
    references: targetNode.componentPropertyReferences,
  };
}

/**
 * Delete a component property from a Component or ComponentSet
 */
async function deleteComponentProperty(params) {
  const { nodeId, propertyKey } = params || {};
  if (!nodeId) throw new Error("Missing nodeId parameter");
  if (!propertyKey) throw new Error("Missing propertyKey parameter");

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);
  if (node.type !== "COMPONENT" && node.type !== "COMPONENT_SET") {
    throw new Error(`Node must be a COMPONENT or COMPONENT_SET`);
  }

  node.deleteComponentProperty(propertyKey);

  return {
    success: true,
    nodeId: node.id,
    deletedKey: propertyKey,
    remainingDefinitions: node.componentPropertyDefinitions,
  };
}

/**
 * Get all component property definitions of a Component, ComponentSet, or Instance
 */
async function getComponentProperties(params) {
  const { nodeId } = params || {};
  if (!nodeId) throw new Error("Missing nodeId parameter");

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);

  return {
    nodeId: node.id,
    nodeName: node.name,
    type: node.type,
    componentPropertyDefinitions: node.componentPropertyDefinitions || {},
    componentProperties: node.componentProperties || {},
  };
}


/**
 * Expose or unexpose a nested component instance's properties to its parent component
 */
async function exposeNestedInstance(params) {
  const { instanceId, isExposed = true } = params || {};
  if (!instanceId) throw new Error("Missing instanceId parameter");

  const instance = await getNodeByIdSafe(instanceId);
  if (!instance) throw new Error(`Instance not found with ID: ${instanceId}`);
  if (instance.type !== "INSTANCE") {
    throw new Error(`Node ${instanceId} is not an INSTANCE (type: ${instance.type})`);
  }

  // Set the isExposedInstance flag
  if ("isExposedInstance" in instance) {
    instance.isExposedInstance = Boolean(isExposed);
  } else {
    throw new Error("isExposedInstance is not supported on this node in Figma API");
  }

  return {
    success: true,
    instanceId: instance.id,
    instanceName: instance.name,
    isExposedInstance: instance.isExposedInstance,
    parentComponentId: instance.parent ? instance.parent.id : null,
    parentComponentName: instance.parent ? instance.parent.name : null,
  };
}


/**
 * Create a Slot in a Component or ComponentSet
 */
/**
 * Create a Native Slot in a Component or ComponentSet (Figma Slots API)
 */
async function createSlotNode(params) {
  const {
    componentId,
    name = "Content Slot",
    stretchChildOnInsert = true,
    minChildren,
    maxChildren,
    displayEmptyByDefault = false,
    allowPreferredValuesOnly = false
  } = params || {};

  if (!componentId) throw new Error("Missing componentId parameter");

  const component = await getNodeByIdSafe(componentId);
  if (!component) throw new Error(`Component not found with ID: ${componentId}`);
  if (component.type !== "COMPONENT" && component.type !== "COMPONENT_SET") {
    throw new Error(`Node ${componentId} must be a COMPONENT or COMPONENT_SET (type: ${component.type})`);
  }

  const slotSettings = {
    stretchChildOnInsert: Boolean(stretchChildOnInsert),
    displayEmptyByDefault: Boolean(displayEmptyByDefault),
    allowPreferredValuesOnly: Boolean(allowPreferredValuesOnly),
  };
  if (minChildren !== undefined && minChildren !== null) slotSettings.minChildren = Number(minChildren);
  if (maxChildren !== undefined && maxChildren !== null) slotSettings.maxChildren = Number(maxChildren);

  let slotNode = null;
  let propertyKey = null;

  // Approach 1: component.createSlot()
  if (typeof component.createSlot === "function") {
    slotNode = component.createSlot();
    if (name) slotNode.name = name;
  }

  // Approach 2: If component.addComponentProperty supports 'SLOT'
  try {
    propertyKey = component.addComponentProperty(name, "SLOT", {
      slotSettings
    });
  } catch (propErr) {
    // If already created or createSlot auto-assigned property, retrieve key
    const existingDefs = component.componentPropertyDefinitions || {};
    for (const [key, def] of Object.entries(existingDefs)) {
      if (def.type === "SLOT" || key.split("#")[0].toLowerCase() === name.toLowerCase()) {
        propertyKey = key;
        break;
      }
    }
  }

  // If slotNode was created, bind propertyKey to it if not auto-linked
  if (slotNode && propertyKey && !slotNode.componentPropertyReferences?.mainComponent) {
    try {
      slotNode.componentPropertyReferences = {
        ...(slotNode.componentPropertyReferences || {}),
        slot: propertyKey
      };
    } catch (e) {}
  }

  return {
    success: true,
    componentId: component.id,
    componentName: component.name,
    slotNodeId: slotNode ? slotNode.id : null,
    slotNodeName: slotNode ? slotNode.name : null,
    slotNodeType: slotNode ? slotNode.type : "SLOT",
    propertyKey,
    slotSettings,
    componentPropertyDefinitions: component.componentPropertyDefinitions || {}
  };
}


// =============================================================================
// FIGMA MOTION API IMPLEMENTATIONS (Phases 1 - 4)
// =============================================================================

/**
 * Verify that the Figma Motion API is available in the current Figma environment.
 */
function assertMotionSupported() {
  if (typeof figma === "undefined" || typeof figma.motion === "undefined") {
    throw new Error(
      "Figma Motion API (figma.motion) is not available in this Figma client or workspace. Ensure Figma Motion beta is enabled for your account and the plugin is running in an updated Figma client."
    );
  }
}

/**
 * Normalize a user-supplied field descriptor into a Figma KeyframeField object.
 * Supports:
 *  - Shorthand property strings: "TRANSLATION_X", "OPACITY", "ROTATION", etc.
 *  - Slash-delimited paint/effect paths: "PAINT/0/COLOR", "EFFECT/0/RADIUS"
 *  - Structured KeyframeField objects: { type: "PROPERTY" | "PAINT" | "EFFECT", name: string, index?: number }
 */
function normalizeKeyframeField(field) {
  if (!field) {
    throw new Error("Missing keyframe field descriptor");
  }
  if (typeof field === "string") {
    const trimmed = field.trim();
    if (trimmed.toUpperCase() === "ALL") {
      return "ALL";
    }
    if (trimmed.includes("/")) {
      const parts = trimmed.split("/");
      const category = parts[0].toUpperCase();
      const idx = parseInt(parts[1], 10) || 0;
      const third = parts[2];
      if (category === "FILLS" || category === "STROKES" || category === "PAINT") {
        const collection = category === "STROKES" ? "strokes" : "fills";
        if (third && third.toLowerCase().startsWith("prop:")) {
          return {
            type: "INDEXED_ITEM",
            collection,
            index: idx,
            propertyId: third.slice(5),
          };
        }
        return {
          type: "INDEXED_ITEM",
          collection,
          index: idx,
        };
      }
      if ((category === "EFFECT" || category === "EFFECTS") && third) {
        if (third.toLowerCase().startsWith("prop:")) {
          return {
            type: "INDEXED_ITEM",
            collection: "effects",
            index: idx,
            propertyId: third.slice(5),
          };
        }
        return {
          type: "INDEXED_ITEM",
          collection: "effects",
          index: idx,
          field: third.toUpperCase(),
        };
      }
    }
    return {
      type: "PROPERTY",
      name: trimmed.toUpperCase(),
    };
  }
  if (typeof field === "object") {
    const type = String(field.type || "PROPERTY").toUpperCase();
    if (type === "INDEXED_ITEM") {
      const out = {
        type: "INDEXED_ITEM",
        collection: String(field.collection || "effects").toLowerCase(),
        index: typeof field.index === "number" ? field.index : 0,
      };
      if (field.propertyId) {
        out.propertyId = String(field.propertyId);
      } else if (field.field) {
        out.field = String(field.field).toUpperCase();
      }
      return out;
    }
    if (type === "PAINT" || type === "FILLS" || type === "STROKES") {
      const out = {
        type: "INDEXED_ITEM",
        collection: type === "STROKES" ? "strokes" : "fills",
        index: typeof field.index === "number" ? field.index : 0,
      };
      if (field.propertyId) out.propertyId = String(field.propertyId);
      return out;
    }
    if (type === "EFFECT" || type === "EFFECTS") {
      const out = {
        type: "INDEXED_ITEM",
        collection: "effects",
        index: typeof field.index === "number" ? field.index : 0,
      };
      if (field.propertyId) {
        out.propertyId = String(field.propertyId);
      } else if (field.name || field.field) {
        out.field = String(field.field || field.name).toUpperCase();
      }
      return out;
    }
    if (field.name) {
      return {
        type: "PROPERTY",
        name: String(field.name).toUpperCase(),
      };
    }
  }
  throw new Error(`Invalid KeyframeField format: ${JSON.stringify(field)}`);
}

/**
 * Normalize a keyframe value into Figma's typed KeyframeValue format:
 *  - number -> { type: "FLOAT", value: number }
 *  - boolean -> { type: "BOOL", value: boolean }
 *  - string -> { type: "TEXT_DATA", value: string }
 *  - { r, g, b, a? } -> { type: "COLOR", value: { r, g, b, a } }
 *  - { type: "FLOAT" | "COLOR" | "BOOL" | "TEXT_DATA" | "VECTOR" | "CIRCLE" | "LINE" | "CIRCLE_POINT" | "COLOR_POINT", value } -> passed through (mapping "BOOLEAN" -> "BOOL")
 */
function normalizeKeyframeValue(val) {
  if (val === undefined || val === null) {
    return undefined;
  }
  if (typeof val === "number") {
    return { type: "FLOAT", value: val };
  }
  if (typeof val === "boolean") {
    return { type: "BOOL", value: val };
  }
  if (typeof val === "string") {
    return { type: "TEXT_DATA", value: val };
  }
  if (typeof val === "object") {
    if (typeof val.type === "string" && "value" in val) {
      const upper = val.type.toUpperCase();
      return {
        type: upper === "BOOLEAN" ? "BOOL" : upper,
        value: val.value,
      };
    }
    if ("r" in val && "g" in val && "b" in val) {
      return {
        type: "COLOR",
        value: {
          r: Number(val.r),
          g: Number(val.g),
          b: Number(val.b),
          a: val.a !== undefined ? Number(val.a) : 1,
        },
      };
    }
  }
  return val;
}

/**
 * Normalize an easing specification into Figma Motion's KeyframeEasing object.
 */
function normalizeKeyframeEasing(easing) {
  if (!easing) {
    return { type: "EASE_IN_AND_OUT" };
  }
  if (typeof easing === "string") {
    return { type: easing.toUpperCase() };
  }
  if (typeof easing === "object" && easing.type) {
    const type = easing.type.toUpperCase();
    if (type === "CUSTOM_CUBIC_BEZIER") {
      const bezier = easing.easingFunctionCubicBezier || easing.bezier || {
        x1: 0.42,
        y1: 0,
        x2: 0.58,
        y2: 1,
      };
      return {
        type: "CUSTOM_CUBIC_BEZIER",
        easingFunctionCubicBezier: {
          x1: Number(bezier.x1 ?? 0.42),
          y1: Number(bezier.y1 ?? 0),
          x2: Number(bezier.x2 ?? 0.58),
          y2: Number(bezier.y2 ?? 1),
        },
      };
    }
    if (type === "CUSTOM_SPRING") {
      const springCfg = easing.easingFunctionSpring || easing.spring || {};
      let bounce = springCfg.bounce;
      if (bounce === undefined || bounce === null) {
        const mass = Number(springCfg.mass ?? 1);
        const stiffness = Number(springCfg.stiffness ?? 100);
        const damping = Number(springCfg.damping ?? 10);
        if (
          typeof figma !== "undefined" &&
          figma.motion &&
          typeof figma.motion.physicalSpringToNormalized === "function"
        ) {
          bounce = figma.motion.physicalSpringToNormalized({ mass, stiffness, damping });
        } else {
          // Fallback analytical approximation if physicalSpringToNormalized is unavailable
          const dampingRatio = damping / (2 * Math.sqrt(mass * stiffness));
          bounce = Math.max(0, Math.min(1, 1 - dampingRatio));
        }
      }
      return {
        type: "CUSTOM_SPRING",
        easingFunctionSpring: {
          bounce: Math.max(0, Math.min(1, Number(bounce))),
        },
      };
    }
    return { type };
  }
  return { type: "EASE_IN_AND_OUT" };
}

/**
 * Helper to automatically extend a node's timeline duration if needed.
 */
function ensureTimelineDuration(node, requiredDurationSeconds) {
  if (!node || !requiredDurationSeconds || requiredDurationSeconds <= 0) return [];
  const updatedTimelines = [];
  try {
    const timelines = node.timelines || [];
    for (const tl of timelines) {
      if (tl && tl.id && (tl.duration === undefined || tl.duration < requiredDurationSeconds)) {
        if (typeof node.setTimelineDuration === "function") {
          node.setTimelineDuration(tl.id, requiredDurationSeconds);
          updatedTimelines.push({
            id: tl.id,
            previousDuration: tl.duration,
            newDuration: requiredDurationSeconds,
          });
        }
      }
    }
  } catch (err) {
    // Non-fatal if timeline is managed at parent level
  }
  return updatedTimelines;
}

// -----------------------------------------------------------------------------
// PHASE 1: MOTION STYLES & PRESETS
// -----------------------------------------------------------------------------

/**
 * 1. Get all built-in Figma Motion styles and local custom animation styles
 */
async function getMotionStyles(params) {
  const { includeBuiltIn = true, includeCustom = true } = params || {};
  assertMotionSupported();

  const builtInStyles = [];
  if (includeBuiltIn && typeof figma.motion.figmaAnimationStyles === "function") {
    const rawBuiltIn = figma.motion.figmaAnimationStyles() || [];
    for (const s of rawBuiltIn) {
      builtInStyles.push({
        styleId: s.styleId || s.id,
        name: s.name,
        category: s.category || null,
        description: s.description || null,
        defaultDuration: s.defaultDuration ?? null,
        raw: s,
      });
    }
  }

  const customStyles = [];
  if (includeCustom && typeof figma.getLocalCustomAnimationStylesAsync === "function") {
    const rawCustom = (await figma.getLocalCustomAnimationStylesAsync()) || [];
    for (const cs of rawCustom) {
      customStyles.push({
        id: cs.id,
        key: cs.key || null,
        name: cs.name,
        description: cs.description || "",
        animationEntries: cs.animationEntries || [],
      });
    }
  }

  return {
    playheadPosition: figma.motion.playheadPosition ?? null,
    builtInStyleCount: builtInStyles.length,
    builtInStyles,
    customStyleCount: customStyles.length,
    customStyles,
  };
}

/**
 * 2. Apply a built-in or custom Motion animation style to one or more nodes
 */
async function applyAnimationStyle(params) {
  const {
    nodeId,
    styleId,
    type,
    duration,
    timelineOffset,
    easing,
    props,
    autoExtendTimeline = true,
  } = params || {};

  assertMotionSupported();
  if (!nodeId) throw new Error("Missing nodeId parameter");
  if (!styleId) throw new Error("Missing styleId parameter");

  const nodeIds = Array.isArray(nodeId) ? nodeId : [nodeId];

  // Auto-detect style type ('FIGMA' vs 'CUSTOM') if not explicitly specified
  let resolvedType = type;
  if (!resolvedType) {
    resolvedType = "FIGMA";
    if (typeof figma.getLocalCustomAnimationStylesAsync === "function") {
      try {
        const localCustom = (await figma.getLocalCustomAnimationStylesAsync()) || [];
        if (localCustom.some((cs) => cs.id === styleId || cs.key === styleId)) {
          resolvedType = "CUSTOM";
        }
      } catch (e) {}
    }
  }

  let config;
  if (resolvedType === "CUSTOM") {
    config = { type: "CUSTOM" };
    if (timelineOffset !== undefined && timelineOffset !== null) {
      config.timelineOffset = Number(timelineOffset);
    }
  } else {
    config = { type: "FIGMA" };
    if (duration !== undefined && duration !== null) {
      config.duration = Number(duration);
    }
    if (timelineOffset !== undefined && timelineOffset !== null) {
      config.timelineOffset = Number(timelineOffset);
    }
    if (props && typeof props === "object") {
      config.props = { ...props };
    }
    if (easing !== undefined && easing !== null) {
      config.props = { ...(config.props || {}), easing: normalizeKeyframeEasing(easing) };
    }
  }

  const results = [];
  for (const targetId of nodeIds) {
    const node = await getNodeByIdSafe(targetId);
    if (!node) {
      throw new Error(`Node not found with ID: ${targetId}`);
    }
    if (typeof node.applyAnimationStyle !== "function") {
      throw new Error(`Node "${node.name}" (${node.type}) does not support applyAnimationStyle`);
    }

    const appliedId = node.applyAnimationStyle(styleId, config);

    let timelineUpdates = [];
    if (autoExtendTimeline) {
      const requiredDuration = (Number(timelineOffset) || 0) + (Number(duration) || 0.4);
      timelineUpdates = ensureTimelineDuration(node, requiredDuration);
    }

    results.push({
      nodeId: node.id,
      nodeName: node.name,
      appliedStyleId: appliedId || styleId,
      configuration: config,
      activeAnimationStyles: node.animationStyles || [],
      timelineUpdates,
    });
  }

  return {
    success: true,
    appliedCount: results.length,
    results: results.length === 1 ? results[0] : results,
  };
}

/**
 * 3. Remove an applied Motion animation style (or all styles) from a node
 */
async function removeAnimationStyle(params) {
  const { nodeId, styleId } = params || {};
  assertMotionSupported();
  if (!nodeId) throw new Error("Missing nodeId parameter");

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);
  if (typeof node.removeAnimationStyle !== "function") {
    throw new Error(`Node "${node.name}" (${node.type}) does not support removeAnimationStyle`);
  }

  const removedIds = [];
  if (styleId) {
    node.removeAnimationStyle(styleId);
    removedIds.push(styleId);
  } else {
    const currentStyles = Array.isArray(node.animationStyles) ? [...node.animationStyles] : [];
    for (const s of currentStyles) {
      const idToRemove = typeof s === "string" ? s : s.id || s.styleId;
      if (idToRemove) {
        node.removeAnimationStyle(idToRemove);
        removedIds.push(idToRemove);
      }
    }
  }

  return {
    success: true,
    nodeId: node.id,
    nodeName: node.name,
    removedStyleIds: removedIds,
    remainingAnimationStyles: node.animationStyles || [],
  };
}

/**
 * 4. Create a reusable local Custom Animation Style
 */
async function createCustomMotionStyle(params) {
  const { name, description, entries = [] } = params || {};
  assertMotionSupported();
  if (!name) throw new Error("Missing name parameter for custom motion style");
  if (typeof figma.createCustomAnimationStyle !== "function") {
    throw new Error("figma.createCustomAnimationStyle is not available in this Figma client");
  }

  const customStyle = figma.createCustomAnimationStyle();
  customStyle.name = name;
  if (description !== undefined && "description" in customStyle) {
    customStyle.description = description;
  }

  const addedEntries = [];
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      if (!entry || !entry.definitionStyleId) continue;
      const entryProps = { ...(entry.props || {}) };
      if (entry.duration !== undefined) {
        entryProps.duration = entry.duration;
      }
      if (entry.timelineOffset !== undefined) {
        entryProps.timelineOffset = entry.timelineOffset;
      }
      if (entry.easing !== undefined) {
        entryProps.easing = entry.easing;
      }
      const added = await customStyle.addAnimationEntryAsync(entry.definitionStyleId, entryProps);
      addedEntries.push(added || { definitionStyleId: entry.definitionStyleId, props: entryProps });
    }
  }

  return {
    success: true,
    id: customStyle.id,
    key: customStyle.key || null,
    name: customStyle.name,
    description: customStyle.description || "",
    animationEntries: customStyle.animationEntries || addedEntries,
  };
}

/**
 * 5. Update an existing local Custom Animation Style
 */
async function updateCustomMotionStyle(params) {
  const {
    customStyleId,
    name,
    description,
    addEntries = [],
    removeEntryIds = [],
    moveAfterStyleId,
  } = params || {};

  assertMotionSupported();
  if (!customStyleId) throw new Error("Missing customStyleId parameter");
  if (typeof figma.getLocalCustomAnimationStylesAsync !== "function") {
    throw new Error("figma.getLocalCustomAnimationStylesAsync is not available");
  }

  const localStyles = (await figma.getLocalCustomAnimationStylesAsync()) || [];
  const customStyle = localStyles.find((s) => s.id === customStyleId || s.key === customStyleId);
  if (!customStyle) {
    throw new Error(`CustomAnimationStyle not found with ID: ${customStyleId}`);
  }

  if (name !== undefined) customStyle.name = name;
  if (description !== undefined && "description" in customStyle) {
    customStyle.description = description;
  }

  if (Array.isArray(removeEntryIds)) {
    for (const entryId of removeEntryIds) {
      if (entryId && typeof customStyle.removeAnimationEntry === "function") {
        customStyle.removeAnimationEntry(entryId);
      }
    }
  }

  if (Array.isArray(addEntries)) {
    for (const entry of addEntries) {
      if (!entry || !entry.definitionStyleId) continue;
      const entryProps = { ...(entry.props || {}) };
      if (entry.duration !== undefined) entryProps.duration = entry.duration;
      if (entry.timelineOffset !== undefined) entryProps.timelineOffset = entry.timelineOffset;
      if (entry.easing !== undefined) entryProps.easing = entry.easing;
      await customStyle.addAnimationEntryAsync(entry.definitionStyleId, entryProps);
    }
  }

  if (moveAfterStyleId !== undefined && typeof figma.moveLocalCustomAnimationStyleAfter === "function") {
    const refStyle =
      moveAfterStyleId === null
        ? null
        : localStyles.find((s) => s.id === moveAfterStyleId || s.key === moveAfterStyleId) || null;
    figma.moveLocalCustomAnimationStyleAfter(customStyle, refStyle);
  }

  return {
    success: true,
    id: customStyle.id,
    name: customStyle.name,
    description: customStyle.description || "",
    animationEntries: customStyle.animationEntries || [],
  };
}

// -----------------------------------------------------------------------------
// PHASE 2: GRANULAR MANUAL KEYFRAME TRACKS & TIMELINES
// -----------------------------------------------------------------------------

/**
 * 6. Apply or replace a manual Motion keyframe track on a node
 */
async function applyKeyframeTrack(params) {
  const {
    nodeId,
    field,
    baseValue,
    keyframes,
    autoExtendTimeline = true,
  } = params || {};

  assertMotionSupported();
  if (!nodeId) throw new Error("Missing nodeId parameter");
  if (!field) throw new Error("Missing field parameter");
  if (!Array.isArray(keyframes) || keyframes.length === 0) {
    throw new Error("keyframes must be a non-empty array");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);
  if (typeof node.applyManualKeyframeTrack !== "function") {
    throw new Error(`Node "${node.name}" (${node.type}) does not support applyManualKeyframeTrack`);
  }

  const normalizedField = normalizeKeyframeField(field);
  const normalizedKeyframes = keyframes
    .map((kf) => ({
      timelinePosition: Number(kf.timelinePosition ?? 0),
      easing: normalizeKeyframeEasing(kf.easing),
      value: normalizeKeyframeValue(kf.value),
    }))
    .sort((a, b) => a.timelinePosition - b.timelinePosition);

  const trackInput = {
    keyframes: normalizedKeyframes,
  };
  if (baseValue !== undefined && baseValue !== null) {
    trackInput.baseValue = normalizeKeyframeValue(baseValue);
  }

  node.applyManualKeyframeTrack(normalizedField, trackInput);

  let timelineUpdates = [];
  const maxPosition = normalizedKeyframes.reduce(
    (max, kf) => Math.max(max, kf.timelinePosition),
    0
  );
  if (autoExtendTimeline && maxPosition > 0) {
    timelineUpdates = ensureTimelineDuration(node, maxPosition);
  }

  return {
    success: true,
    nodeId: node.id,
    nodeName: node.name,
    field: normalizedField,
    keyframeCount: normalizedKeyframes.length,
    maxTimelinePosition: maxPosition,
    timelineUpdates,
  };
}

/**
 * 7. Remove a manual Motion keyframe track from a node (or all manual tracks if field === 'ALL')
 */
async function removeKeyframeTrack(params) {
  const { nodeId, field } = params || {};
  assertMotionSupported();
  if (!nodeId) throw new Error("Missing nodeId parameter");
  if (!field) throw new Error("Missing field parameter");

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);
  if (typeof node.removeManualKeyframeTrack !== "function") {
    throw new Error(`Node "${node.name}" (${node.type}) does not support removeManualKeyframeTrack`);
  }

  const normalizedField = normalizeKeyframeField(field);
  const removedFields = [];

  if (normalizedField === "ALL") {
    const existingTracks = node.manualKeyframeTracks || [];
    if (Array.isArray(existingTracks)) {
      for (const t of existingTracks) {
        if (t && t.field) {
          node.removeManualKeyframeTrack(t.field);
          removedFields.push(t.field);
        }
      }
    } else if (typeof existingTracks === "object") {
      for (const key of Object.keys(existingTracks)) {
        const trackObj = existingTracks[key];
        const targetField = (trackObj && trackObj.field) || normalizeKeyframeField(key);
        try {
          node.removeManualKeyframeTrack(targetField);
          removedFields.push(targetField);
        } catch (e) {}
      }
    }
  } else {
    node.removeManualKeyframeTrack(normalizedField);
    removedFields.push(normalizedField);
  }

  return {
    success: true,
    nodeId: node.id,
    nodeName: node.name,
    removedFields,
  };
}

/**
 * 8. Set or update the duration of a Motion timeline on a node
 */
async function setTimelineDuration(params) {
  const { nodeId, durationSeconds, timelineId } = params || {};
  assertMotionSupported();
  if (!nodeId) throw new Error("Missing nodeId parameter");
  if (durationSeconds === undefined || Number(durationSeconds) <= 0) {
    throw new Error("durationSeconds must be a positive number");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);
  if (typeof node.setTimelineDuration !== "function") {
    throw new Error(`Node "${node.name}" (${node.type}) does not support setTimelineDuration`);
  }

  const targetDuration = Number(durationSeconds);
  const updatedTimelines = [];

  if (timelineId) {
    node.setTimelineDuration(timelineId, targetDuration);
    updatedTimelines.push({ id: timelineId, duration: targetDuration });
  } else {
    const timelines = node.timelines || [];
    if (timelines.length === 0) {
      throw new Error(
        `Node "${node.name}" (${node.id}) does not belong to any active Motion timelines yet. Apply an animation style or keyframe track first.`
      );
    }
    for (const tl of timelines) {
      node.setTimelineDuration(tl.id, targetDuration);
      updatedTimelines.push({
        id: tl.id,
        previousDuration: tl.duration,
        newDuration: targetDuration,
      });
    }
  }

  return {
    success: true,
    nodeId: node.id,
    nodeName: node.name,
    updatedTimelines,
    timelines: node.timelines || [],
  };
}

// -----------------------------------------------------------------------------
// PHASE 3: SPRING PHYSICS & EASING HELPERS
// -----------------------------------------------------------------------------

/**
 * 9. Convert physical spring parameters (mass, stiffness, damping) to normalized bounce
 */
async function calculateSpringCurve(params) {
  const { mass = 1, stiffness = 100, damping = 10 } = params || {};
  assertMotionSupported();

  const m = Number(mass);
  const k = Number(stiffness);
  const c = Number(damping);

  let normalizedBounce;
  if (typeof figma.motion.physicalSpringToNormalized === "function") {
    normalizedBounce = figma.motion.physicalSpringToNormalized({
      mass: m,
      stiffness: k,
      damping: c,
    });
  } else {
    const dampingRatio = c / (2 * Math.sqrt(m * k));
    normalizedBounce = Math.max(0, Math.min(1, 1 - dampingRatio));
  }

  // Compute physical diagnostics (undamped natural frequency & damping ratio)
  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(m * k));
  const settlingDurationEstimate =
    zeta < 1 ? Number(Math.min(3.0, Math.max(0.25, 4 / (zeta * omega0))).toFixed(2)) : 0.4;

  return {
    physicalSpring: { mass: m, stiffness: k, damping: c },
    normalizedBounce: Number(normalizedBounce.toFixed(4)),
    dampingRatio: Number(zeta.toFixed(4)),
    estimatedDurationSeconds: settlingDurationEstimate,
    easingObject: {
      type: "CUSTOM_SPRING",
      easingFunctionSpring: {
        bounce: normalizedBounce,
      },
    },
  };
}

/**
 * 10. High-level convenience tool to animate one or more tracks on a node with CUSTOM_SPRING
 */
async function applySpringAnimation(params) {
  const {
    nodeId,
    tracks = [],
    spring = {},
    startTime = 0,
    duration = 0.5,
    autoExtendTimeline = true,
  } = params || {};

  assertMotionSupported();
  if (!nodeId) throw new Error("Missing nodeId parameter");
  if (!Array.isArray(tracks) || tracks.length === 0) {
    throw new Error("tracks must be a non-empty array of property animations");
  }

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);
  if (typeof node.applyManualKeyframeTrack !== "function") {
    throw new Error(`Node "${node.name}" (${node.type}) does not support applyManualKeyframeTrack`);
  }

  const springEasing = normalizeKeyframeEasing({
    type: "CUSTOM_SPRING",
    easingFunctionSpring: spring,
  });

  const appliedTracks = [];
  let maxEndTime = 0;

  for (const track of tracks) {
    const normalizedField = normalizeKeyframeField(track.field);
    const tStart = Number(track.startTime ?? startTime ?? 0);
    const tDuration = Number(track.duration ?? duration ?? 0.5);
    const tEnd = tStart + tDuration;
    if (tEnd > maxEndTime) maxEndTime = tEnd;

    const fromVal = normalizeKeyframeValue(track.fromValue);
    const toVal = normalizeKeyframeValue(track.toValue);

    const keyframes = [];
    if (tStart > 0) {
      // Hold initial value from 0 to tStart so element stays in initial state before spring fires
      keyframes.push({
        timelinePosition: 0,
        easing: { type: "HOLD" },
        value: fromVal,
      });
    }
    keyframes.push({
      timelinePosition: tStart,
      easing: { type: "LINEAR" },
      value: fromVal,
    });
    keyframes.push({
      timelinePosition: tEnd,
      easing: springEasing,
      value: toVal,
    });

    node.applyManualKeyframeTrack(normalizedField, {
      baseValue: fromVal,
      keyframes,
    });

    appliedTracks.push({
      field: normalizedField,
      startTime: tStart,
      endTime: tEnd,
      fromValue: fromVal,
      toValue: toVal,
      easing: springEasing,
    });
  }

  let timelineUpdates = [];
  if (autoExtendTimeline && maxEndTime > 0) {
    timelineUpdates = ensureTimelineDuration(node, maxEndTime);
  }

  return {
    success: true,
    nodeId: node.id,
    nodeName: node.name,
    springEasing,
    appliedTrackCount: appliedTracks.length,
    appliedTracks,
    timelineUpdates,
  };
}

// -----------------------------------------------------------------------------
// PHASE 4: MULTI-LAYER CHOREOGRAPHY & INSPECTION
// -----------------------------------------------------------------------------

/**
 * 11. Choreograph staggered animations across child nodes or an explicit node list
 */
async function staggerChildrenAnimation(params) {
  const {
    parentNodeId,
    nodeIds,
    order = "FORWARD",
    staggerDelay = 0.06,
    initialDelay = 0,
    duration = 0.4,
    styleId,
    styleType,
    tracks,
    autoExtendTimeline = true,
  } = params || {};

  assertMotionSupported();

  let targetNodes = [];
  if (Array.isArray(nodeIds) && nodeIds.length > 0) {
    for (const id of nodeIds) {
      const n = await getNodeByIdSafe(id);
      if (n) targetNodes.push(n);
    }
  } else if (parentNodeId) {
    const parent = await getNodeByIdSafe(parentNodeId);
    if (!parent) throw new Error(`Parent node not found with ID: ${parentNodeId}`);
    if (!("children" in parent) || !Array.isArray(parent.children)) {
      throw new Error(`Node "${parent.name}" (${parent.type}) does not have child nodes`);
    }
    targetNodes = parent.children.filter((c) => c.visible !== false);
  } else {
    throw new Error("Either parentNodeId or nodeIds must be provided");
  }

  if (targetNodes.length === 0) {
    throw new Error("No target nodes found to stagger");
  }

  // Sort nodes according to requested choreography order
  const orderedNodes = [...targetNodes];
  const orderUpper = String(order).toUpperCase();
  if (orderUpper === "REVERSE") {
    orderedNodes.reverse();
  } else if (orderUpper === "TOP_TO_BOTTOM") {
    orderedNodes.sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0));
  } else if (orderUpper === "LEFT_TO_RIGHT") {
    orderedNodes.sort((a, b) => (a.x ?? 0) - (b.x ?? 0) || (a.y ?? 0) - (b.y ?? 0));
  } else if (orderUpper === "CENTER_OUT") {
    const mid = (orderedNodes.length - 1) / 2;
    orderedNodes.sort((a, b) => {
      const idxA = targetNodes.indexOf(a);
      const idxB = targetNodes.indexOf(b);
      return Math.abs(idxA - mid) - Math.abs(idxB - mid);
    });
  }

  // Default to a clean entrance track (OPACITY 0->1 + TRANSLATION_Y 20->0) if neither styleId nor tracks provided
  const effectiveTracks =
    !styleId && (!Array.isArray(tracks) || tracks.length === 0)
      ? [
          { field: "OPACITY", fromValue: 0, toValue: 1, easing: "EASE_OUT" },
          { field: "TRANSLATION_Y", fromValue: 20, toValue: 0, easing: "EASE_OUT" },
        ]
      : tracks;

  const choreographedNodes = [];
  let maxSequenceTime = 0;

  for (let i = 0; i < orderedNodes.length; i++) {
    const child = orderedNodes[i];
    const childStart = Number((Number(initialDelay) + i * Number(staggerDelay)).toFixed(4));
    const childDuration = Number(duration);
    const childEnd = Number((childStart + childDuration).toFixed(4));
    if (childEnd > maxSequenceTime) maxSequenceTime = childEnd;

    const childSummary = {
      index: i,
      nodeId: child.id,
      nodeName: child.name,
      startTime: childStart,
      endTime: childEnd,
      duration: childDuration,
    };

    if (styleId && typeof child.applyAnimationStyle === "function") {
      const styleCfg = {
        duration: childDuration,
        timelineOffset: childStart,
      };
      if (styleType) styleCfg.type = styleType;
      child.applyAnimationStyle(styleId, styleCfg);
      childSummary.appliedStyleId = styleId;
    }

    if (Array.isArray(effectiveTracks) && typeof child.applyManualKeyframeTrack === "function") {
      childSummary.appliedTracks = [];
      for (const tr of effectiveTracks) {
        const normalizedField = normalizeKeyframeField(tr.field);
        const fromVal = normalizeKeyframeValue(tr.fromValue);
        const toVal = normalizeKeyframeValue(tr.toValue);
        const easingObj = normalizeKeyframeEasing(tr.easing || "EASE_OUT");
        const holdFromZero = tr.holdInitialValueFromZero !== false;

        const keyframes = [];
        if (childStart > 0 && holdFromZero) {
          keyframes.push({
            timelinePosition: 0,
            easing: { type: "HOLD" },
            value: fromVal,
          });
        }
        keyframes.push({
          timelinePosition: childStart,
          easing: { type: "LINEAR" },
          value: fromVal,
        });
        keyframes.push({
          timelinePosition: childEnd,
          easing: easingObj,
          value: toVal,
        });

        child.applyManualKeyframeTrack(normalizedField, {
          baseValue: fromVal,
          keyframes,
        });
        childSummary.appliedTracks.push(normalizedField);
      }
    }

    choreographedNodes.push(childSummary);
  }

  let timelineUpdates = [];
  if (autoExtendTimeline && maxSequenceTime > 0 && orderedNodes.length > 0) {
    timelineUpdates = ensureTimelineDuration(orderedNodes[0], maxSequenceTime);
  }

  return {
    success: true,
    order: orderUpper,
    nodeCount: choreographedNodes.length,
    staggerDelay: Number(staggerDelay),
    initialDelay: Number(initialDelay),
    itemDuration: Number(duration),
    totalSequenceDuration: maxSequenceTime,
    choreographedNodes,
    timelineUpdates,
  };
}

/**
 * Helper to generate developer handoff code specs (CSS & Framer Motion) from a node's animations
 */
function buildDeveloperCodeSpecs(nodeData) {
  const tracks = nodeData.manualKeyframeTracks || [];
  const trackList = Array.isArray(tracks)
    ? tracks
    : Object.entries(tracks).map(([k, v]) => ({ field: k, ...(v || {}) }));

  const framerInitial = {};
  const framerAnimate = {};
  const framerTransition = {};
  const cssKeyframes = {};

  const propMap = {
    TRANSLATION_X: { framer: "x", css: "transform: translateX", unit: "px" },
    TRANSLATION_Y: { framer: "y", css: "transform: translateY", unit: "px" },
    ROTATION: { framer: "rotate", css: "transform: rotate", unit: "deg" },
    OPACITY: { framer: "opacity", css: "opacity", unit: "" },
    SCALE_X: { framer: "scaleX", css: "transform: scaleX", unit: "" },
    SCALE_Y: { framer: "scaleY", css: "transform: scaleY", unit: "" },
    WIDTH: { framer: "width", css: "width", unit: "px" },
    HEIGHT: { framer: "height", css: "height", unit: "px" },
    CORNER_RADIUS: { framer: "borderRadius", css: "border-radius", unit: "px" },
  };

  for (const track of trackList) {
    const fieldName =
      typeof track.field === "string"
        ? track.field
        : track.field && track.field.name
        ? track.field.name
        : null;
    const kfs = track.keyframes || [];
    if (!fieldName || kfs.length === 0) continue;

    const mapped = propMap[fieldName] || {
      framer: fieldName.toLowerCase(),
      css: fieldName.toLowerCase(),
      unit: "",
    };

    const firstKf = kfs[0];
    const lastKf = kfs[kfs.length - 1];
    const firstVal =
      firstKf.value && typeof firstKf.value === "object" && "value" in firstKf.value
        ? firstKf.value.value
        : firstKf.value;
    const lastVal =
      lastKf.value && typeof lastKf.value === "object" && "value" in lastKf.value
        ? lastKf.value.value
        : lastKf.value;

    framerInitial[mapped.framer] = firstVal;
    framerAnimate[mapped.framer] = kfs.length > 2 ? kfs.map((k) => k.value?.value ?? k.value) : lastVal;

    const startT = firstKf.timelinePosition ?? 0;
    const endT = lastKf.timelinePosition ?? 0;
    const dur = Math.max(0, Number((endT - startT).toFixed(4)));
    const lastEasing = lastKf.easing || {};

    const transitionSpec = {
      duration: dur,
      delay: startT,
    };
    if (lastEasing.type === "CUSTOM_SPRING" && lastEasing.easingFunctionSpring) {
      transitionSpec.type = "spring";
      transitionSpec.bounce = lastEasing.easingFunctionSpring.bounce;
    } else if (lastEasing.type === "CUSTOM_CUBIC_BEZIER" && lastEasing.easingFunctionCubicBezier) {
      const b = lastEasing.easingFunctionCubicBezier;
      transitionSpec.ease = [b.x1, b.y1, b.x2, b.y2];
    } else if (lastEasing.type) {
      transitionSpec.ease = lastEasing.type.toLowerCase().replace(/_/g, "-");
    }

    framerTransition[mapped.framer] = transitionSpec;
    cssKeyframes[fieldName] = kfs.map((k) => ({
      timeSeconds: k.timelinePosition,
      value: `${k.value?.value ?? k.value}${mapped.unit}`,
      easing: k.easing?.type || "LINEAR",
    }));
  }

  return {
    framerMotion: {
      initial: framerInitial,
      animate: framerAnimate,
      transition: framerTransition,
    },
    cssSummary: cssKeyframes,
  };
}

/**
 * 12. Inspect all Figma Motion data on a node (and optionally its direct children)
 */
async function getNodeAnimations(params) {
  const { nodeId, includeChildren = false, generateCodeSpecs = true } = params || {};
  assertMotionSupported();
  if (!nodeId) throw new Error("Missing nodeId parameter");

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);

  function extractNodeMotion(n) {
    const timelines = n.timelines || [];
    const animationStyles = n.animationStyles || [];
    const manualKeyframeTracks = n.manualKeyframeTracks || [];
    const animations = n.animations || [];
    const hasAny =
      timelines.length > 0 ||
      animationStyles.length > 0 ||
      manualKeyframeTracks.length > 0 ||
      animations.length > 0;

    const info = {
      nodeId: n.id,
      nodeName: n.name,
      nodeType: n.type,
    };
    if (timelines.length > 0) info.timelines = timelines;
    if (animationStyles.length > 0) info.animationStyles = animationStyles;
    if (manualKeyframeTracks.length > 0) info.manualKeyframeTracks = manualKeyframeTracks;
    if (animations.length > 0) info.animations = animations;

    if (generateCodeSpecs && hasAny) {
      const specs = buildDeveloperCodeSpecs({
        timelines,
        animationStyles,
        manualKeyframeTracks,
        animations,
      });
      if (specs && Object.keys(specs).length > 0) {
        info.codeSpecs = specs;
      }
    }
    info._hasMotion = hasAny;
    return info;
  }

  const rootMotion = extractNodeMotion(node);
  delete rootMotion._hasMotion;
  const result = {
    playheadPosition: figma.motion.playheadPosition ?? null,
    node: rootMotion,
  };

  if (includeChildren && "children" in node && Array.isArray(node.children)) {
    result.childrenChecked = node.children.length;
    const animatedChildren = [];
    for (const child of node.children) {
      const cm = extractNodeMotion(child);
      if (cm._hasMotion) {
        delete cm._hasMotion;
        animatedChildren.push(cm);
      }
    }
    result.children = animatedChildren;
  }

  return result;
}

/**
 * 13. Clear all Motion animation styles and manual keyframe tracks from a node
 */
async function clearNodeAnimations(params) {
  const { nodeId, recursive = false } = params || {};
  assertMotionSupported();
  if (!nodeId) throw new Error("Missing nodeId parameter");

  const rootNode = await getNodeByIdSafe(nodeId);
  if (!rootNode) throw new Error(`Node not found with ID: ${nodeId}`);

  const clearedNodes = [];

  function clearSingleNode(n) {
    let stylesRemoved = 0;
    let tracksRemoved = 0;

    // Remove applied animation styles
    if (typeof n.removeAnimationStyle === "function" && Array.isArray(n.animationStyles)) {
      const styles = [...n.animationStyles];
      for (const s of styles) {
        const sId = typeof s === "string" ? s : s.id || s.styleId;
        if (sId) {
          try {
            n.removeAnimationStyle(sId);
            stylesRemoved++;
          } catch (e) {}
        }
      }
    }

    // Remove manual keyframe tracks
    if (typeof n.removeManualKeyframeTrack === "function" && n.manualKeyframeTracks) {
      const tracks = n.manualKeyframeTracks;
      if (Array.isArray(tracks)) {
        for (const t of [...tracks]) {
          if (t && t.field) {
            try {
              n.removeManualKeyframeTrack(t.field);
              tracksRemoved++;
            } catch (e) {}
          }
        }
      } else if (typeof tracks === "object") {
        for (const key of Object.keys(tracks)) {
          const trackObj = tracks[key];
          const field = (trackObj && trackObj.field) || normalizeKeyframeField(key);
          try {
            n.removeManualKeyframeTrack(field);
            tracksRemoved++;
          } catch (e) {}
        }
      }
    }

    if (stylesRemoved > 0 || tracksRemoved > 0 || n.id === rootNode.id) {
      clearedNodes.push({
        nodeId: n.id,
        nodeName: n.name,
        stylesRemoved,
        tracksRemoved,
      });
    }

    if (recursive && "children" in n && Array.isArray(n.children)) {
      for (const child of n.children) {
        clearSingleNode(child);
      }
    }
  }

  clearSingleNode(rootNode);

  return {
    success: true,
    rootNodeId: rootNode.id,
    recursive: Boolean(recursive),
    clearedNodeCount: clearedNodes.length,
    clearedNodes,
  };
}


// =============================================================================
// FIGMA CODE, JSX & SPEC IMPLEMENTATIONS (Phases 1 - 3)
// =============================================================================

/**
 * Convert a hex color string (e.g., "#FF3E9F" or "#111") or RGB object to { r, g, b, a } (0-1)
 */
function parseColorToRgba(input) {
  if (!input) return null;
  if (typeof input === "object" && "r" in input && "g" in input && "b" in input) {
    return {
      r: Number(input.r),
      g: Number(input.g),
      b: Number(input.b),
      a: input.a !== undefined ? Number(input.a) : 1,
    };
  }
  if (typeof input === "string") {
    let hex = input.trim().replace(/^#/, "");
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
        return { r, g, b, a };
      }
    }
  }
  return null;
}

/**
 * Convert a Figma RGB/RGBA color (0-1) to a CSS hex string (e.g. "#ff3e9f")
 */
function rgbToHexString(color, opacity = 1) {
  if (!color || typeof color !== "object") return "#000000";
  const r = Math.round(Math.max(0, Math.min(1, Number(color.r ?? 0))) * 255);
  const g = Math.round(Math.max(0, Math.min(1, Number(color.g ?? 0))) * 255);
  const b = Math.round(Math.max(0, Math.min(1, Number(color.b ?? 0))) * 255);
  const hex =
    "#" +
    [r, g, b]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  const a = opacity !== undefined ? Number(opacity) : Number(color.a ?? 1);
  if (a < 1) {
    return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(2))})`;
  }
  return hex;
}

/**
 * Lightweight JSX string parser that converts Figma JSX markup into a JSON AST:
 * { type: "AutoLayout", props: { ... }, children: [ ... ] }
 */
function parseJsxStringToAst(jsxString) {
  const src = String(jsxString || "").trim();
  let pos = 0;

  function skipWhitespace() {
    while (pos < src.length && /\s/.test(src[pos])) pos++;
  }

  function parseAttributeValue() {
    skipWhitespace();
    if (src[pos] === '"' || src[pos] === "'") {
      const quote = src[pos++];
      let val = "";
      while (pos < src.length && src[pos] !== quote) {
        val += src[pos++];
      }
      pos++; // consume closing quote
      return val;
    }
    if (src[pos] === "{") {
      pos++; // consume '{'
      let depth = 1;
      let expr = "";
      while (pos < src.length && depth > 0) {
        if (src[pos] === "{") depth++;
        else if (src[pos] === "}") depth--;
        if (depth > 0) expr += src[pos];
        pos++;
      }
      const trimmed = expr.trim();
      if (trimmed === "true") return true;
      if (trimmed === "false") return false;
      if (trimmed !== "" && !isNaN(Number(trimmed))) return Number(trimmed);
      try {
        return JSON.parse(trimmed);
      } catch (e) {
        // Attempt relaxed object literal parse e.g. { top: 10, bottom: 10 }
        try {
          const jsonNormalized = trimmed
            .replace(/(['"])?([a-zA-Z0-9_]+)(['"])?\s*:/g, '"$2":')
            .replace(/'/g, '"');
          return JSON.parse(jsonNormalized);
        } catch (e2) {
          return trimmed;
        }
      }
    }
    return true;
  }

  function parseElement() {
    skipWhitespace();
    if (src[pos] !== "<") return null;
    pos++; // consume '<'

    // Read tag name
    let tagName = "";
    while (pos < src.length && /[a-zA-Z0-9_.]/.test(src[pos])) {
      tagName += src[pos++];
    }

    const props = {};
    while (pos < src.length) {
      skipWhitespace();
      if (src.startsWith("/>", pos)) {
        pos += 2;
        return { type: tagName, props, children: [] };
      }
      if (src[pos] === ">") {
        pos++;
        break;
      }
      // Parse attribute name
      let attrName = "";
      while (pos < src.length && /[a-zA-Z0-9_-]/.test(src[pos])) {
        attrName += src[pos++];
      }
      if (!attrName) {
        pos++;
        continue;
      }
      skipWhitespace();
      if (src[pos] === "=") {
        pos++;
        props[attrName] = parseAttributeValue();
      } else {
        props[attrName] = true;
      }
    }

    // Parse children until </tagName>
    const children = [];
    while (pos < src.length) {
      if (src.startsWith("</", pos)) {
        pos += 2;
        while (pos < src.length && src[pos] !== ">") pos++;
        pos++; // consume '>'
        break;
      }
      if (src[pos] === "<") {
        const childEl = parseElement();
        if (childEl) children.push(childEl);
      } else {
        let text = "";
        while (pos < src.length && src[pos] !== "<") {
          text += src[pos++];
        }
        const cleaned = text.replace(/\s+/g, " ").trim();
        if (cleaned) {
          // Strip surrounding braces if {"text"}
          if (cleaned.startsWith("{") && cleaned.endsWith("}")) {
            const inner = cleaned.slice(1, -1).trim().replace(/^['"]|['"]$/g, "");
            if (inner) children.push(inner);
          } else {
            children.push(cleaned);
          }
        }
      }
    }

    return { type: tagName, props, children };
  }

  return parseElement();
}

/**
 * Build native Figma nodes recursively from a parsed JSX AST
 */
async function buildNativeNodeFromJsxAst(astNode, parentContainer) {
  if (!astNode) return null;
  if (typeof astNode === "string" || typeof astNode === "number") {
    const textNode = figma.createText();
    await loadFontCached({ family: "Inter", style: "Regular" });
    textNode.characters = String(astNode);
    if (parentContainer && "appendChild" in parentContainer) {
      parentContainer.appendChild(textNode);
    }
    return textNode;
  }

  const tag = String(astNode.type || "AutoLayout");
  const props = astNode.props || {};
  const children = Array.isArray(astNode.children) ? astNode.children : [];

  let node = null;

  if (tag === "Text" || tag === "Span") {
    node = figma.createText();
    const family = props.fontFamily || props.font || "Inter";
    let style = "Regular";
    const fw = props.fontWeight;
    if (fw === "bold" || fw === 700 || fw === "700" || fw === "Bold") style = "Bold";
    else if (fw === "semibold" || fw === 600 || fw === "600" || fw === "SemiBold") style = "Semi Bold";
    else if (fw === "medium" || fw === 500 || fw === "500" || fw === "Medium") style = "Medium";
    else if (typeof props.fontStyle === "string") style = props.fontStyle;

    try {
      await loadFontCached({ family, style });
      node.fontName = { family, style };
    } catch (e) {
      try {
        await loadFontCached({ family: "Inter", style: style === "Semi Bold" ? "Bold" : style });
        node.fontName = { family: "Inter", style: style === "Semi Bold" ? "Bold" : style };
      } catch (e2) {
        await loadFontCached({ family: "Inter", style: "Regular" });
      }
    }

    const textContent =
      props.characters !== undefined
        ? String(props.characters)
        : children
            .map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : ""))
            .join("");
    node.characters = textContent;

    if (props.fontSize) node.fontSize = Number(props.fontSize);
    if (props.letterSpacing && typeof props.letterSpacing === "number") {
      node.letterSpacing = { value: Number(props.letterSpacing), unit: "PIXELS" };
    }
    if (props.lineHeight && typeof props.lineHeight === "number") {
      node.lineHeight = { value: Number(props.lineHeight), unit: "PIXELS" };
    }
    if (props.horizontalAlignText) {
      node.textAlignHorizontal = String(props.horizontalAlignText).toUpperCase();
    }
  } else if (tag === "Rectangle") {
    node = figma.createRectangle();
  } else if (tag === "Ellipse") {
    node = figma.createEllipse();
  } else if (tag === "Line") {
    node = figma.createLine();
  } else if (tag === "SVG" && (props.src || props.svg)) {
    node = figma.createNodeFromSvg(String(props.src || props.svg));
  } else {
    // AutoLayout or Frame
    node = figma.createFrame();
    if (tag === "AutoLayout" || props.direction || props.spacing !== undefined || props.padding !== undefined) {
      const dir = String(props.direction || "horizontal").toUpperCase();
      node.layoutMode = dir === "VERTICAL" ? "VERTICAL" : "HORIZONTAL";
      node.primaryAxisSizingMode = "AUTO";
      node.counterAxisSizingMode = "AUTO";

      if (props.spacing !== undefined) {
        node.itemSpacing = Number(props.spacing);
      }
      if (props.padding !== undefined) {
        if (typeof props.padding === "number") {
          node.paddingTop = props.padding;
          node.paddingRight = props.padding;
          node.paddingBottom = props.padding;
          node.paddingLeft = props.padding;
        } else if (typeof props.padding === "object") {
          node.paddingTop = Number(props.padding.top ?? props.padding.vertical ?? 0);
          node.paddingBottom = Number(props.padding.bottom ?? props.padding.vertical ?? 0);
          node.paddingLeft = Number(props.padding.left ?? props.padding.horizontal ?? 0);
          node.paddingRight = Number(props.padding.right ?? props.padding.horizontal ?? 0);
        }
      }
      if (props.paddingTop !== undefined) node.paddingTop = Number(props.paddingTop);
      if (props.paddingBottom !== undefined) node.paddingBottom = Number(props.paddingBottom);
      if (props.paddingLeft !== undefined) node.paddingLeft = Number(props.paddingLeft);
      if (props.paddingRight !== undefined) node.paddingRight = Number(props.paddingRight);

      if (props.verticalAlignItems) {
        const alignMap = { top: "MIN", center: "CENTER", bottom: "MAX", baseline: "BASELINE" };
        const mapped = alignMap[String(props.verticalAlignItems).toLowerCase()];
        if (mapped) {
          if (node.layoutMode === "HORIZONTAL") node.counterAxisAlignItems = mapped;
          else node.primaryAxisAlignItems = mapped;
        }
      }
      if (props.horizontalAlignItems) {
        const alignMap = { left: "MIN", center: "CENTER", right: "MAX" };
        const mapped = alignMap[String(props.horizontalAlignItems).toLowerCase()];
        if (mapped) {
          if (node.layoutMode === "HORIZONTAL") node.primaryAxisAlignItems = mapped;
          else node.counterAxisAlignItems = mapped;
        }
      }
    }
  }

  if (props.name) {
    node.name = String(props.name);
  } else if (tag !== "Text") {
    node.name = tag;
  }

  // Apply fill
  if (props.fill !== undefined) {
    const rgba = parseColorToRgba(props.fill);
    if (rgba && "fills" in node) {
      node.fills = [
        {
          type: "SOLID",
          color: { r: rgba.r, g: rgba.g, b: rgba.b },
          opacity: rgba.a ?? 1,
        },
      ];
    }
  } else if (tag === "AutoLayout" || tag === "Frame") {
    // Transparent background by default if no fill specified on AutoLayout
    if (props.fill === undefined) {
      node.fills = [];
    }
  }

  // Apply stroke
  if (props.stroke !== undefined && "strokes" in node) {
    const sRgba = parseColorToRgba(props.stroke);
    if (sRgba) {
      node.strokes = [
        {
          type: "SOLID",
          color: { r: sRgba.r, g: sRgba.g, b: sRgba.b },
          opacity: sRgba.a ?? 1,
        },
      ];
      node.strokeWeight = Number(props.strokeWidth ?? props.strokeWeight ?? 1);
    }
  }

  // Apply cornerRadius
  if (props.cornerRadius !== undefined && "cornerRadius" in node) {
    node.cornerRadius = Number(props.cornerRadius);
  }

  // Apply opacity
  if (props.opacity !== undefined && "opacity" in node) {
    node.opacity = Number(props.opacity);
  }

  // Apply dimensions
  if (
    (typeof props.width === "number" || typeof props.height === "number") &&
    typeof node.resize === "function"
  ) {
    const w = typeof props.width === "number" ? props.width : node.width;
    const h = typeof props.height === "number" ? props.height : node.height;
    if (node.type === "FRAME" && node.layoutMode !== "NONE") {
      if (typeof props.width === "number") {
        if (node.layoutMode === "HORIZONTAL") node.primaryAxisSizingMode = "FIXED";
        else node.counterAxisSizingMode = "FIXED";
      }
      if (typeof props.height === "number") {
        if (node.layoutMode === "VERTICAL") node.primaryAxisSizingMode = "FIXED";
        else node.counterAxisSizingMode = "FIXED";
      }
    }
    node.resize(Math.max(1, w), Math.max(1, h));
  }

  if (parentContainer && "appendChild" in parentContainer) {
    parentContainer.appendChild(node);
    if (props.width === "fill-parent" && "layoutSizingHorizontal" in node) {
      try {
        node.layoutSizingHorizontal = "FILL";
      } catch (e) {}
    }
    if (props.height === "fill-parent" && "layoutSizingVertical" in node) {
      try {
        node.layoutSizingVertical = "FILL";
      } catch (e) {}
    }
  }

  if (typeof props.x === "number") node.x = props.x;
  if (typeof props.y === "number") node.y = props.y;

  // Build children for container nodes
  if (tag !== "Text" && tag !== "Span" && "appendChild" in node) {
    for (const childAst of children) {
      await buildNativeNodeFromJsxAst(childAst, node);
    }
  }

  return node;
}

/**
 * 1. Create Node from JSX (Code -> Figma Layers)
 */
async function createNodeFromJsx(params) {
  const { jsx, parentId, x, y, name } = params || {};
  if (!jsx) throw new Error("Missing jsx parameter");

  const ast = typeof jsx === "string" ? parseJsxStringToAst(jsx) : jsx;
  if (!ast || !ast.type) {
    throw new Error("Could not parse JSX input into a valid element tree");
  }

  let parentNode = figma.currentPage;
  if (parentId) {
    const foundParent = await getNodeByIdSafe(parentId);
    if (!foundParent) throw new Error(`Parent node not found with ID: ${parentId}`);
    if ("appendChild" in foundParent) {
      parentNode = foundParent;
    }
  }

  let createdNode = null;
  let methodUsed = "native_jsx_builder";

  // Try native figma.createNodeFromJSXAsync if figma.widget.h is available
  if (
    typeof figma.createNodeFromJSXAsync === "function" &&
    figma.widget &&
    typeof figma.widget.h === "function"
  ) {
    try {
      function toWidgetVNode(nodeAst) {
        if (typeof nodeAst === "string" || typeof nodeAst === "number") return String(nodeAst);
        const comp = figma.widget[nodeAst.type] || nodeAst.type;
        const childVNodes = (nodeAst.children || []).map(toWidgetVNode);
        return figma.widget.h(comp, nodeAst.props || {}, ...childVNodes);
      }
      const vnode = toWidgetVNode(ast);
      createdNode = await figma.createNodeFromJSXAsync(vnode);
      if (createdNode && parentNode && "appendChild" in parentNode) {
        parentNode.appendChild(createdNode);
      }
      methodUsed = "createNodeFromJSXAsync";
    } catch (widgetErr) {
      // Fallback to our high-fidelity native JSX builder
      createdNode = null;
    }
  }

  if (!createdNode) {
    createdNode = await buildNativeNodeFromJsxAst(ast, parentNode);
  }

  if (!createdNode) {
    throw new Error("Failed to instantiate node from JSX");
  }

  if (name) createdNode.name = name;
  if (typeof x === "number") createdNode.x = x;
  if (typeof y === "number") createdNode.y = y;

  return {
    success: true,
    methodUsed,
    nodeId: createdNode.id,
    nodeName: createdNode.name,
    nodeType: createdNode.type,
    width: createdNode.width,
    height: createdNode.height,
    x: createdNode.x,
    y: createdNode.y,
    childCount: "children" in createdNode ? createdNode.children.length : 0,
  };
}

/**
 * 2. Extract Node to Code (Figma Layers -> Figma Code Layer TSX / Figma JSX / CSS)
 */
async function extractNodeToCode(params) {
  const {
    nodeId,
    format = "REACT_TAILWIND",
    componentName,
    includeMotion = true,
    maxDepth = 6,
    placeOnCanvas = false,
  } = params || {};

  if (!nodeId) throw new Error("Missing nodeId parameter");
  const rootNode = await getNodeByIdSafe(nodeId);
  if (!rootNode) throw new Error(`Node not found with ID: ${nodeId}`);

  const fmtUpper = String(format).toUpperCase();
  const safeComponentName =
    (componentName || rootNode.name || "FigmaComponent")
      .replace(/[^a-zA-Z0-9]+(.)/g, (_, chr) => chr.toUpperCase())
      .replace(/[^a-zA-Z0-9]/g, "")
      .replace(/^[0-9]+/, "") || "FigmaComponent";
  const compIdentifier = safeComponentName[0].toUpperCase() + safeComponentName.slice(1);

  let hasMotionTracks = false;

  // Helper to convert a node's styles into Tailwind utility classes
  function getTailwindClasses(n, isRoot = false) {
    const classes = [];

    if ("layoutMode" in n && n.layoutMode && n.layoutMode !== "NONE") {
      classes.push("flex");
      classes.push(n.layoutMode === "VERTICAL" ? "flex-col" : "flex-row");

      const primaryMap = {
        MIN: "justify-start",
        CENTER: "justify-center",
        MAX: "justify-end",
        SPACE_BETWEEN: "justify-between",
        SPACE_EVENLY: "justify-evenly",
        SPACE_AROUND: "justify-around",
      };
      const counterMap = {
        MIN: "items-start",
        CENTER: "items-center",
        MAX: "items-end",
        BASELINE: "items-baseline",
      };
      if (primaryMap[n.primaryAxisAlignItems]) classes.push(primaryMap[n.primaryAxisAlignItems]);
      if (counterMap[n.counterAxisAlignItems]) classes.push(counterMap[n.counterAxisAlignItems]);

      if (n.itemSpacing && n.itemSpacing > 0) {
        classes.push(`gap-[${Math.round(n.itemSpacing)}px]`);
      }

      const pt = Math.round(n.paddingTop || 0);
      const pr = Math.round(n.paddingRight || 0);
      const pb = Math.round(n.paddingBottom || 0);
      const pl = Math.round(n.paddingLeft || 0);
      if (pt > 0 || pr > 0 || pb > 0 || pl > 0) {
        if (pt === pr && pr === pb && pb === pl) {
          classes.push(`p-[${pt}px]`);
        } else if (pt === pb && pl === pr) {
          if (pt > 0) classes.push(`py-[${pt}px]`);
          if (pl > 0) classes.push(`px-[${pl}px]`);
        } else {
          if (pt > 0) classes.push(`pt-[${pt}px]`);
          if (pr > 0) classes.push(`pr-[${pr}px]`);
          if (pb > 0) classes.push(`pb-[${pb}px]`);
          if (pl > 0) classes.push(`pl-[${pl}px]`);
        }
      }
    } else if ("children" in n && Array.isArray(n.children) && n.children.length > 0) {
      classes.push("relative");
    }

    if (isRoot || ("layoutSizingHorizontal" in n && n.layoutSizingHorizontal === "FIXED")) {
      if (n.width) classes.push(`w-[${Math.round(n.width)}px]`);
    } else if ("layoutSizingHorizontal" in n && n.layoutSizingHorizontal === "FILL") {
      classes.push("w-full");
    }

    if ("layoutSizingVertical" in n && n.layoutSizingVertical === "FIXED") {
      if (n.height) classes.push(`h-[${Math.round(n.height)}px]`);
    }

    if (n.type !== "TEXT" && Array.isArray(n.fills)) {
      const solidFill = n.fills.find((f) => f && f.visible !== false && f.type === "SOLID");
      if (solidFill && solidFill.color) {
        const hex = rgbToHexString(solidFill.color, solidFill.opacity ?? 1);
        classes.push(`bg-[${hex}]`);
      }
    }

    if (Array.isArray(n.strokes) && n.strokes.length > 0 && n.strokeWeight > 0) {
      const solidStroke = n.strokes.find((s) => s && s.visible !== false && s.type === "SOLID");
      if (solidStroke && solidStroke.color) {
        const hex = rgbToHexString(solidStroke.color, solidStroke.opacity ?? 1);
        classes.push(`border-[${Math.round(n.strokeWeight)}px]`);
        classes.push(`border-[${hex}]`);
      }
    }

    if (typeof n.cornerRadius === "number" && n.cornerRadius > 0) {
      classes.push(`rounded-[${Math.round(n.cornerRadius)}px]`);
    }

    if (n.type === "TEXT") {
      if (typeof n.fontSize === "number") classes.push(`text-[${Math.round(n.fontSize)}px]`);
      if (typeof n.fontWeight === "number") classes.push(`font-[${n.fontWeight}]`);
      if (Array.isArray(n.fills)) {
        const textFill = n.fills.find((f) => f && f.visible !== false && f.type === "SOLID");
        if (textFill && textFill.color) {
          const hex = rgbToHexString(textFill.color, textFill.opacity ?? 1);
          classes.push(`text-[${hex}]`);
        }
      }
    }

    return classes.join(" ");
  }

  // Build React + Tailwind TSX recursively
  function buildReactTsx(n, depth = 0) {
    const indent = "  ".repeat(depth + 2);
    if (n.visible === false || depth > maxDepth) return "";

    const tw = getTailwindClasses(n, depth === 0);
    let motionAttrs = "";
    let useMotionTag = false;

    if (includeMotion && n.manualKeyframeTracks) {
      const specs = buildDeveloperCodeSpecs({
        manualKeyframeTracks: n.manualKeyframeTracks,
      });
      if (specs && specs.framerMotion && Object.keys(specs.framerMotion.animate || {}).length > 0) {
        hasMotionTracks = true;
        useMotionTag = true;
        motionAttrs = ` initial={${JSON.stringify(specs.framerMotion.initial)}} animate={${JSON.stringify(
          specs.framerMotion.animate
        )}} transition={${JSON.stringify(specs.framerMotion.transition)}}`;
      }
    }

    if (n.type === "TEXT") {
      const tag = useMotionTag ? "motion.span" : "span";
      const safeText = String(n.characters || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      return `${indent}<${tag}${tw ? ` className="${tw}"` : ""}${motionAttrs}>${safeText}</${tag}>`;
    }

    const tag = useMotionTag ? "motion.div" : "div";
    const children =
      "children" in n && Array.isArray(n.children)
        ? n.children.map((c) => buildReactTsx(c, depth + 1)).filter(Boolean)
        : [];

    if (children.length === 0) {
      return `${indent}<${tag}${tw ? ` className="${tw}"` : ""}${motionAttrs} />`;
    }

    return `${indent}<${tag}${tw ? ` className="${tw}"` : ""}${motionAttrs}>\n${children.join(
      "\n"
    )}\n${indent}</${tag}>`;
  }

  // Build Figma Widget JSX (<AutoLayout>, <Text>, <Rectangle>) recursively
  function buildFigmaJsx(n, depth = 0) {
    const indent = "  ".repeat(depth);
    if (n.visible === false || depth > maxDepth) return "";

    const nameAttr = n.name ? ` name=${JSON.stringify(n.name)}` : "";

    if (n.type === "TEXT") {
      const fontSize = typeof n.fontSize === "number" ? ` fontSize={${Math.round(n.fontSize)}}` : "";
      const fw =
        typeof n.fontWeight === "number" && n.fontWeight >= 700
          ? ` fontWeight="bold"`
          : typeof n.fontWeight === "number" && n.fontWeight >= 500
          ? ` fontWeight={${n.fontWeight}}`
          : "";
      let fillAttr = "";
      if (Array.isArray(n.fills)) {
        const f = n.fills.find((p) => p && p.visible !== false && p.type === "SOLID");
        if (f && f.color) fillAttr = ` fill="${rgbToHexString(f.color, f.opacity ?? 1)}"`;
      }
      const escaped = String(n.characters || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      return `${indent}<Text${nameAttr}${fontSize}${fw}${fillAttr}>${escaped}</Text>`;
    }

    if (n.type === "RECTANGLE" || n.type === "ELLIPSE") {
      const tag = n.type === "ELLIPSE" ? "Ellipse" : "Rectangle";
      const wAttr = n.width ? ` width={${Math.round(n.width)}}` : "";
      const hAttr = n.height ? ` height={${Math.round(n.height)}}` : "";
      const crAttr =
        typeof n.cornerRadius === "number" && n.cornerRadius > 0
          ? ` cornerRadius={${Math.round(n.cornerRadius)}}`
          : "";
      let fillAttr = "";
      if (Array.isArray(n.fills)) {
        const f = n.fills.find((p) => p && p.visible !== false && p.type === "SOLID");
        if (f && f.color) fillAttr = ` fill="${rgbToHexString(f.color, f.opacity ?? 1)}"`;
      }
      return `${indent}<${tag}${nameAttr}${wAttr}${hAttr}${crAttr}${fillAttr} />`;
    }

    const isAutoLayout = "layoutMode" in n && n.layoutMode && n.layoutMode !== "NONE";
    const tag = isAutoLayout ? "AutoLayout" : "Frame";
    let attrs = nameAttr;
    if (isAutoLayout) {
      attrs += ` direction="${n.layoutMode === "VERTICAL" ? "vertical" : "horizontal"}"`;
      if (n.itemSpacing) attrs += ` spacing={${Math.round(n.itemSpacing)}}`;
      const pt = Math.round(n.paddingTop || 0);
      const pr = Math.round(n.paddingRight || 0);
      const pb = Math.round(n.paddingBottom || 0);
      const pl = Math.round(n.paddingLeft || 0);
      if (pt > 0 || pr > 0 || pb > 0 || pl > 0) {
        if (pt === pr && pr === pb && pb === pl) {
          attrs += ` padding={${pt}}`;
        } else {
          attrs += ` padding={{ top: ${pt}, right: ${pr}, bottom: ${pb}, left: ${pl} }}`;
        }
      }
    } else {
      if (n.width) attrs += ` width={${Math.round(n.width)}}`;
      if (n.height) attrs += ` height={${Math.round(n.height)}}`;
    }

    if (typeof n.cornerRadius === "number" && n.cornerRadius > 0) {
      attrs += ` cornerRadius={${Math.round(n.cornerRadius)}}`;
    }
    if (Array.isArray(n.fills)) {
      const f = n.fills.find((p) => p && p.visible !== false && p.type === "SOLID");
      if (f && f.color) attrs += ` fill="${rgbToHexString(f.color, f.opacity ?? 1)}"`;
    }

    const children =
      "children" in n && Array.isArray(n.children)
        ? n.children.map((c) => buildFigmaJsx(c, depth + 1)).filter(Boolean)
        : [];

    if (children.length === 0) {
      return `${indent}<${tag}${attrs} />`;
    }
    return `${indent}<${tag}${attrs}>\n${children.join("\n")}\n${indent}</${tag}>`;
  }

  const output = {
    nodeId: rootNode.id,
    nodeName: rootNode.name,
    nodeType: rootNode.type,
    componentName: compIdentifier,
  };

  if (fmtUpper === "ALL" || fmtUpper === "REACT_TAILWIND") {
    const jsxBody = buildReactTsx(rootNode, 0);
    const imports = ['import React from "react";'];
    if (hasMotionTracks) {
      imports.push('import { motion } from "motion/react";');
    }
    output.reactTailwindCode = `${imports.join("\n")}\n\nexport default function ${compIdentifier}() {\n  return (\n${jsxBody}\n  );\n}`;
  }

  if (fmtUpper === "ALL" || fmtUpper === "FIGMA_JSX") {
    output.figmaJsxCode = buildFigmaJsx(rootNode, 0);
  }

  if (fmtUpper === "ALL" || fmtUpper === "CSS") {
    if (typeof rootNode.getCSSAsync === "function") {
      try {
        output.computedCss = await rootNode.getCSSAsync();
      } catch (e) {
        output.computedCss = {};
      }
    }
  }

  if (placeOnCanvas) {
    const codeToPlace = output.reactTailwindCode || output.figmaJsxCode || JSON.stringify(output.computedCss, null, 2);
    const placed = await createCodeBlock({
      code: codeToPlace,
      codeLanguage: "TYPESCRIPT",
      name: `${compIdentifier}.tsx`,
      attachToNodeId: rootNode.id,
    });
    output.placedCodeNode = placed;
  }

  return output;
}

/**
 * 3. Create Code Block / Code Layer Card on Canvas
 */
async function createCodeBlock(params) {
  const {
    code,
    codeLanguage = "TYPESCRIPT",
    name,
    x = 0,
    y = 0,
    width = 560,
    parentId,
    attachToNodeId,
  } = params || {};

  if (code === undefined || code === null) {
    throw new Error("Missing code parameter");
  }

  let targetX = Number(x);
  let targetY = Number(y);
  let parentNode = figma.currentPage;

  if (parentId) {
    const foundParent = await getNodeByIdSafe(parentId);
    if (foundParent && "appendChild" in foundParent) {
      parentNode = foundParent;
    }
  }

  if (attachToNodeId) {
    const attached = await getNodeByIdSafe(attachToNodeId);
    if (attached) {
      targetX = (attached.x ?? 0) + (attached.width ?? 0) + 80;
      targetY = attached.y ?? 0;
      if (attached.parent && "appendChild" in attached.parent && !parentId) {
        parentNode = attached.parent;
      }
    }
  }

  const langUpper = String(codeLanguage).toUpperCase();

  // Attempt native figma.createCodeBlock() first
  if (typeof figma.createCodeBlock === "function") {
    try {
      const cb = figma.createCodeBlock();
      cb.code = String(code);
      try {
        cb.codeLanguage = langUpper;
      } catch (e) {}
      if (name) cb.name = name;
      if (parentNode && "appendChild" in parentNode) {
        parentNode.appendChild(cb);
      }
      cb.x = targetX;
      cb.y = targetY;
      return {
        success: true,
        nodeId: cb.id,
        nodeName: cb.name,
        nodeType: cb.type,
        codeLanguage: cb.codeLanguage,
        x: cb.x,
        y: cb.y,
        width: cb.width,
        height: cb.height,
      };
    } catch (cbErr) {
      // Fallback to dark-themed Code Layer Frame if FigJam CODE_BLOCK is restricted in this editor tab
    }
  }

  // Fallback: Build a sleek Code Layer Card Frame on the Figma Design canvas
  const card = figma.createFrame();
  card.name = name || `Code // ${langUpper}`;
  card.layoutMode = "VERTICAL";
  card.primaryAxisSizingMode = "AUTO";
  card.counterAxisSizingMode = "FIXED";
  card.resize(Math.max(320, Number(width)), 200);
  card.paddingTop = 20;
  card.paddingBottom = 24;
  card.paddingLeft = 24;
  card.paddingRight = 24;
  card.itemSpacing = 16;
  card.cornerRadius = 12;
  card.fills = [{ type: "SOLID", color: { r: 0.09, g: 0.09, b: 0.12 } }];
  card.strokes = [{ type: "SOLID", color: { r: 0.22, g: 0.22, b: 0.28 } }];
  card.strokeWeight = 1;

  // Store raw code and language in pluginData for programmatic updates
  try {
    card.setPluginData("mcp_node_kind", "CODE_BLOCK");
    card.setPluginData("code", String(code));
    card.setPluginData("codeLanguage", langUpper);
  } catch (e) {}

  await loadFontCached({ family: "Inter", style: "Bold" });
  await loadFontCached({ family: "Inter", style: "Regular" });

  // Header bar
  const header = figma.createFrame();
  header.name = "Code Header";
  header.layoutMode = "HORIZONTAL";
  header.primaryAxisAlignItems = "SPACE_BETWEEN";
  header.counterAxisAlignItems = "CENTER";
  header.primaryAxisSizingMode = "FIXED";
  header.counterAxisSizingMode = "AUTO";
  header.resize(Math.max(272, Number(width) - 48), 24);
  header.fills = [];

  const titleText = figma.createText();
  titleText.fontName = { family: "Inter", style: "Bold" };
  titleText.fontSize = 13;
  titleText.fills = [{ type: "SOLID", color: { r: 0.65, g: 0.72, b: 0.85 } }];
  titleText.characters = `${name || "Code Snippet"}  •  ${langUpper}`;
  header.appendChild(titleText);
  card.appendChild(header);

  // Code body text
  const codeText = figma.createText();
  codeText.name = "Code Content";
  codeText.fontName = { family: "Inter", style: "Regular" };
  codeText.fontSize = 12;
  codeText.lineHeight = { value: 19, unit: "PIXELS" };
  codeText.fills = [{ type: "SOLID", color: { r: 0.9, g: 0.92, b: 0.96 } }];
  codeText.characters = String(code);
  card.appendChild(codeText);
  try {
    codeText.layoutSizingHorizontal = "FILL";
  } catch (e) {}

  if (parentNode && "appendChild" in parentNode) {
    parentNode.appendChild(card);
  }
  card.x = targetX;
  card.y = targetY;

  return {
    success: true,
    nodeId: card.id,
    nodeName: card.name,
    nodeType: card.type,
    codeLanguage: langUpper,
    x: card.x,
    y: card.y,
    width: card.width,
    height: card.height,
  };
}

/**
 * 4. Update Code Block
 */
async function updateCodeBlock(params) {
  const { nodeId, code, codeLanguage, name } = params || {};
  if (!nodeId) throw new Error("Missing nodeId parameter");

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);

  if (name) node.name = name;

  if (node.type === "CODE_BLOCK") {
    if (code !== undefined) node.code = String(code);
    if (codeLanguage !== undefined) node.codeLanguage = String(codeLanguage).toUpperCase();
    return {
      success: true,
      nodeId: node.id,
      nodeName: node.name,
      nodeType: node.type,
      codeLanguage: node.codeLanguage,
    };
  }

  // Fallback Code Card Frame update
  if ("children" in node && Array.isArray(node.children)) {
    if (code !== undefined) {
      try {
        node.setPluginData("code", String(code));
      } catch (e) {}
      const contentNode = node.children.find((c) => c.name === "Code Content" && c.type === "TEXT");
      if (contentNode) {
        await loadFontCached(contentNode.fontName);
        contentNode.characters = String(code);
      }
    }
    if (codeLanguage !== undefined) {
      try {
        node.setPluginData("codeLanguage", String(codeLanguage).toUpperCase());
      } catch (e) {}
    }
    return {
      success: true,
      nodeId: node.id,
      nodeName: node.name,
      nodeType: node.type,
      codeLanguage: codeLanguage || node.getPluginData("codeLanguage") || "TYPESCRIPT",
    };
  }

  throw new Error(`Node "${node.name}" (${node.type}) is not a CODE_BLOCK or Code Layer card`);
}

/**
 * 5. Get Node CSS (Native node.getCSSAsync)
 */
async function getNodeCss(params) {
  const { nodeId, includeChildren = false } = params || {};
  if (!nodeId) throw new Error("Missing nodeId parameter");

  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);

  async function extractSingleCss(n) {
    let css = {};
    if (typeof n.getCSSAsync === "function") {
      try {
        css = await n.getCSSAsync();
      } catch (e) {}
    }

    const out = {
      nodeId: n.id,
      nodeName: n.name,
      nodeType: n.type,
      cssObject: css,
    };
    if ("inferredAutoLayout" in n && n.inferredAutoLayout) {
      out.inferredAutoLayout = n.inferredAutoLayout;
    }
    if (n.boundVariables && Object.keys(n.boundVariables).length > 0) {
      out.boundVariables = n.boundVariables;
    }
    return out;
  }

  const result = await extractSingleCss(node);
  if (includeChildren && "children" in node && Array.isArray(node.children)) {
    result.children = [];
    for (const child of node.children) {
      result.children.push(await extractSingleCss(child));
    }
  }

  return result;
}

/**
 * 6. Manage Dev Resources (GitHub / Storybook / Code Layer Links)
 */
async function manageDevResources(params) {
  const {
    nodeId,
    action = "LIST",
    url,
    name,
    newUrl,
    includeChildren = false,
  } = params || {};

  if (!nodeId) throw new Error("Missing nodeId parameter");
  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);

  const act = String(action).toUpperCase();

  if (act === "ADD") {
    if (!url) throw new Error("Missing url parameter for ADD dev resource");
    if (typeof node.addDevResourceAsync !== "function") {
      throw new Error(`Node "${node.name}" does not support addDevResourceAsync`);
    }
    await node.addDevResourceAsync(url, name);
  } else if (act === "EDIT") {
    if (!url) throw new Error("Missing url parameter (currentUrl) for EDIT dev resource");
    if (typeof node.editDevResourceAsync !== "function") {
      throw new Error(`Node "${node.name}" does not support editDevResourceAsync`);
    }
    const updateObj = {};
    if (name !== undefined) updateObj.name = name;
    if (newUrl !== undefined) updateObj.url = newUrl;
    await node.editDevResourceAsync(url, updateObj);
  } else if (act === "DELETE") {
    if (!url) throw new Error("Missing url parameter for DELETE dev resource");
    if (typeof node.deleteDevResourceAsync !== "function") {
      throw new Error(`Node "${node.name}" does not support deleteDevResourceAsync`);
    }
    await node.deleteDevResourceAsync(url);
  }

  let devResources = [];
  if (typeof node.getDevResourcesAsync === "function") {
    try {
      devResources = await node.getDevResourcesAsync({ includeChildren: Boolean(includeChildren) });
    } catch (e) {}
  }

  return {
    success: true,
    action: act,
    nodeId: node.id,
    nodeName: node.name,
    devResources,
  };
}

/**
 * 7. Set Markdown Spec (Annotations, Pinned Properties, Category, Description Markdown & Dev Status)
 */
async function setMarkdownSpec(params) {
  const {
    nodeId,
    markdown,
    pinnedProperties,
    categoryId,
    categoryName,
    categoryColor = "blue",
    appendAnnotation = false,
    componentDescriptionMarkdown,
    devStatus,
    devStatusDescription,
  } = params || {};

  if (!nodeId) throw new Error("Missing nodeId parameter");
  const node = await getNodeByIdSafe(nodeId);
  if (!node) throw new Error(`Node not found with ID: ${nodeId}`);

  let resolvedCategoryId = categoryId;
  if (!resolvedCategoryId && categoryName && figma.annotations) {
    try {
      const categories = (await figma.annotations.getAnnotationCategoriesAsync()) || [];
      const existing = categories.find(
        (c) => c.label.toLowerCase() === String(categoryName).trim().toLowerCase()
      );
      if (existing) {
        resolvedCategoryId = existing.id;
      } else if (typeof figma.annotations.addAnnotationCategoryAsync === "function") {
        const createdCat = await figma.annotations.addAnnotationCategoryAsync({
          label: String(categoryName).trim(),
          color: String(categoryColor).toLowerCase(),
        });
        if (createdCat) resolvedCategoryId = createdCat.id;
      }
    } catch (e) {}
  }

  // Update node.annotations if markdown or pinnedProperties or category provided
  if (
    (markdown !== undefined || pinnedProperties !== undefined || resolvedCategoryId !== undefined) &&
    "annotations" in node
  ) {
    let normalizedMd = markdown;
    if (
      typeof normalizedMd === "string" &&
      figma.util &&
      typeof figma.util.normalizeMarkdown === "function"
    ) {
      try {
        normalizedMd = figma.util.normalizeMarkdown(normalizedMd);
      } catch (e) {}
    }

    const newAnnotation = {};
    if (normalizedMd !== undefined) {
      newAnnotation.labelMarkdown = normalizedMd;
    }
    if (Array.isArray(pinnedProperties) && pinnedProperties.length > 0) {
      newAnnotation.properties = pinnedProperties.map((p) => ({
        type: typeof p === "string" ? p : p.type,
      }));
    }
    if (resolvedCategoryId) {
      newAnnotation.categoryId = resolvedCategoryId;
    }

    const existingAnnotations = Array.isArray(node.annotations) ? [...node.annotations] : [];
    node.annotations = appendAnnotation
      ? [...existingAnnotations, newAnnotation]
      : [newAnnotation];
  }

  // Update descriptionMarkdown on COMPONENT or COMPONENT_SET
  const descMd = componentDescriptionMarkdown ?? (node.type === "COMPONENT" || node.type === "COMPONENT_SET" ? markdown : undefined);
  if (descMd !== undefined && "descriptionMarkdown" in node) {
    try {
      node.descriptionMarkdown = descMd;
    } catch (e) {}
  }

  // Update devStatus if requested
  if (devStatus !== undefined && "devStatus" in node) {
    try {
      if (devStatus === "NONE" || devStatus === null) {
        node.devStatus = null;
      } else {
        const statusObj = { type: devStatus };
        if (devStatusDescription) statusObj.description = devStatusDescription;
        node.devStatus = statusObj;
      }
    } catch (e) {}
  }

  return {
    success: true,
    nodeId: node.id,
    nodeName: node.name,
    nodeType: node.type,
    categoryId: resolvedCategoryId || null,
    annotations: node.annotations || [],
    descriptionMarkdown: "descriptionMarkdown" in node ? node.descriptionMarkdown : null,
    devStatus: "devStatus" in node ? node.devStatus : null,
  };
}

/**
 * 8. Get Node Specs (Read all Markdown Specs, Categories, Dev Resources & Measurements)
 */
async function getNodeSpecs(params) {
  const { nodeId, includeChildren = true } = params || {};
  if (!nodeId) throw new Error("Missing nodeId parameter");

  const rootNode = await getNodeByIdSafe(nodeId);
  if (!rootNode) throw new Error(`Node not found with ID: ${nodeId}`);

  // Build category map
  const categoryMap = {};
  if (figma.annotations && typeof figma.annotations.getAnnotationCategoriesAsync === "function") {
    try {
      const cats = (await figma.annotations.getAnnotationCategoriesAsync()) || [];
      for (const c of cats) {
        categoryMap[c.id] = {
          id: c.id,
          label: c.label,
          color: c.color,
          isPreset: c.isPreset,
        };
      }
    } catch (e) {}
  }

  async function inspectSingleNodeSpec(n) {
    const rawAnnotations = Array.isArray(n.annotations) ? n.annotations : [];
    const enrichedAnnotations = rawAnnotations.map((a) => ({
      label: a.label || null,
      labelMarkdown: a.labelMarkdown || null,
      properties: a.properties || [],
      categoryId: a.categoryId || null,
      category: a.categoryId ? categoryMap[a.categoryId] || null : null,
    }));

    let devResources = [];
    if (typeof n.getDevResourcesAsync === "function") {
      try {
        devResources = await n.getDevResourcesAsync({ includeChildren: false });
      } catch (e) {}
    }

    return {
      nodeId: n.id,
      nodeName: n.name,
      nodeType: n.type,
      annotations: enrichedAnnotations,
      description: "description" in n ? n.description : null,
      descriptionMarkdown: "descriptionMarkdown" in n ? n.descriptionMarkdown : null,
      devStatus: "devStatus" in n ? n.devStatus : null,
      devResources,
    };
  }

  const rootSpec = await inspectSingleNodeSpec(rootNode);
  const childSpecs = [];

  async function traverseChildren(container) {
    if (!("children" in container) || !Array.isArray(container.children)) return;
    for (const child of container.children) {
      const hasAnnotations = Array.isArray(child.annotations) && child.annotations.length > 0;
      const hasDesc = Boolean(child.descriptionMarkdown || child.description);
      const hasStatus = Boolean(child.devStatus);
      if (hasAnnotations || hasDesc || hasStatus) {
        childSpecs.push(await inspectSingleNodeSpec(child));
      }
      await traverseChildren(child);
    }
  }

  if (includeChildren) {
    await traverseChildren(rootNode);
  }

  return {
    node: rootSpec,
    annotatedChildrenCount: childSpecs.length,
    annotatedChildren: childSpecs,
    availableCategories: Object.values(categoryMap),
  };
}

/**
 * 9. Manage Spec / Annotation Categories
 */
async function manageSpecCategories(params) {
  const {
    action = "LIST",
    categoryId,
    label,
    color = "blue",
  } = params || {};

  if (!figma.annotations || typeof figma.annotations.getAnnotationCategoriesAsync !== "function") {
    throw new Error("figma.annotations API is not available in this Figma client");
  }

  const act = String(action).toUpperCase();

  if (act === "CREATE") {
    if (!label) throw new Error("Missing label parameter for CREATE spec category");
    const created = await figma.annotations.addAnnotationCategoryAsync({
      label: String(label),
      color: String(color).toLowerCase(),
    });
    return {
      success: true,
      action: act,
      category: {
        id: created.id,
        label: created.label,
        color: created.color,
        isPreset: created.isPreset,
      },
    };
  }

  if (act === "UPDATE") {
    if (!categoryId) throw new Error("Missing categoryId parameter for UPDATE spec category");
    const cat = await figma.annotations.getAnnotationCategoryByIdAsync(categoryId);
    if (!cat) throw new Error(`AnnotationCategory not found with ID: ${categoryId}`);
    if (label !== undefined && typeof cat.setLabel === "function") cat.setLabel(String(label));
    if (color !== undefined && typeof cat.setColor === "function") {
      cat.setColor(String(color).toLowerCase());
    }
    return {
      success: true,
      action: act,
      category: {
        id: cat.id,
        label: cat.label,
        color: cat.color,
        isPreset: cat.isPreset,
      },
    };
  }

  if (act === "DELETE") {
    if (!categoryId) throw new Error("Missing categoryId parameter for DELETE spec category");
    const cat = await figma.annotations.getAnnotationCategoryByIdAsync(categoryId);
    if (!cat) throw new Error(`AnnotationCategory not found with ID: ${categoryId}`);
    if (typeof cat.remove === "function") cat.remove();
    return {
      success: true,
      action: act,
      deletedCategoryId: categoryId,
    };
  }

  const allCategories = (await figma.annotations.getAnnotationCategoriesAsync()) || [];
  return {
    success: true,
    action: "LIST",
    count: allCategories.length,
    categories: allCategories.map((c) => ({
      id: c.id,
      label: c.label,
      color: c.color,
      isPreset: c.isPreset,
    })),
  };
}

/**
 * 10. Generate Canvas Spec Card ('D'-style Visual Markdown Spec Document on Canvas)
 */
async function generateCanvasSpecCard(params) {
  const {
    targetNodeId,
    title,
    subtitle,
    status = "READY_FOR_DEV",
    overview,
    sections = [],
    codeSnippet,
    autoExtractTargetSpecs = true,
    bindToTargetAnnotation = true,
    x,
    y,
    width = 520,
    parentId,
  } = params || {};

  if (!title) throw new Error("Missing title parameter for Spec card");

  let targetNode = null;
  if (targetNodeId) {
    targetNode = await getNodeByIdSafe(targetNodeId);
    if (!targetNode) throw new Error(`Target node not found with ID: ${targetNodeId}`);
  }

  // Compile full Markdown string for AI / Dev Mode annotations
  const mdLines = [`## ${title}`];
  if (subtitle) mdLines.push(`*${subtitle}* — **Status:** \`${status}\``);
  if (overview) mdLines.push(`\n${overview}`);

  const allSections = Array.isArray(sections) ? [...sections] : [];

  // Auto-extract target node anatomy & tokens if requested
  if (targetNode && autoExtractTargetSpecs) {
    const anatomyLines = [
      `- **Node ID:** \`${targetNode.id}\` (${targetNode.type})`,
      `- **Dimensions:** \`${Math.round(targetNode.width)}px × ${Math.round(targetNode.height)}px\``,
    ];
    if ("layoutMode" in targetNode && targetNode.layoutMode !== "NONE") {
      anatomyLines.push(
        `- **Auto Layout:** \`${targetNode.layoutMode}\` | Gap: \`${Math.round(
          targetNode.itemSpacing || 0
        )}px\` | Padding: \`${Math.round(targetNode.paddingTop || 0)}px ${Math.round(
          targetNode.paddingRight || 0
        )}px ${Math.round(targetNode.paddingBottom || 0)}px ${Math.round(
          targetNode.paddingLeft || 0
        )}px\``
      );
    }
    if (typeof targetNode.cornerRadius === "number" && targetNode.cornerRadius > 0) {
      anatomyLines.push(`- **Corner Radius:** \`${Math.round(targetNode.cornerRadius)}px\``);
    }
    if ("children" in targetNode && Array.isArray(targetNode.children)) {
      anatomyLines.push(`- **Child Layers:** ${targetNode.children.length} direct children`);
    }
    allSections.unshift({
      heading: "Component Anatomy & Layout Specs",
      body: anatomyLines.join("\n"),
    });
  }

  for (const sec of allSections) {
    if (!sec || !sec.heading) continue;
    mdLines.push(`\n## ${sec.heading}\n${sec.body || ""}`);
  }

  if (codeSnippet) {
    mdLines.push(`\n## Implementation Reference\n\`\`\`tsx\n${codeSnippet}\n\`\`\``);
  }

  const compiledMarkdown = mdLines.join("\n");

  // Bind compiled Markdown to targetNode's native annotations if requested
  if (targetNode && bindToTargetAnnotation) {
    try {
      await setMarkdownSpec({
        nodeId: targetNode.id,
        markdown: compiledMarkdown,
        categoryName: "Technical Spec",
        categoryColor: "VIOLET",
        devStatus: status === "READY_FOR_DEV" || status === "COMPLETED" ? status : undefined,
      });
    } catch (e) {}
  }

  // Build visual Spec Document Card on the canvas using our JSX builder
  const statusColors = {
    DRAFT: { bg: "#F3F4F6", text: "#4B5563" },
    IN_REVIEW: { bg: "#FEF3C7", text: "#B45309" },
    READY_FOR_DEV: { bg: "#DCFCE7", text: "#15803D" },
    COMPLETED: { bg: "#DBEAFE", text: "#1D4ED8" },
  };
  const badgeColor = statusColors[status] || statusColors.READY_FOR_DEV;

  const cardChildren = [
    {
      type: "AutoLayout",
      props: {
        name: "Spec Header",
        direction: "vertical",
        spacing: 8,
        width: Number(width) - 56,
      },
      children: [
        {
          type: "AutoLayout",
          props: {
            name: "Badge Row",
            direction: "horizontal",
            spacing: 8,
          },
          children: [
            {
              type: "AutoLayout",
              props: {
                name: "Spec Tag",
                padding: { top: 4, bottom: 4, left: 10, right: 10 },
                fill: "#F3E8FF",
                cornerRadius: 6,
              },
              children: [
                {
                  type: "Text",
                  props: { fontSize: 11, fontWeight: "bold", fill: "#7E22CE" },
                  children: ["FIGMA SPEC"],
                },
              ],
            },
            {
              type: "AutoLayout",
              props: {
                name: "Status Pill",
                padding: { top: 4, bottom: 4, left: 10, right: 10 },
                fill: badgeColor.bg,
                cornerRadius: 6,
              },
              children: [
                {
                  type: "Text",
                  props: { fontSize: 11, fontWeight: "bold", fill: badgeColor.text },
                  children: [String(status)],
                },
              ],
            },
          ],
        },
        {
          type: "Text",
          props: { fontSize: 22, fontWeight: "bold", fill: "#111827" },
          children: [String(title)],
        },
        ...(subtitle
          ? [
              {
                type: "Text",
                props: { fontSize: 13, fill: "#6B7280" },
                children: [String(subtitle)],
              },
            ]
          : []),
      ],
    },
  ];

  if (overview) {
    cardChildren.push({
      type: "AutoLayout",
      props: {
        name: "Overview Box",
        direction: "vertical",
        padding: 14,
        fill: "#F9FAFB",
        cornerRadius: 8,
        width: Number(width) - 56,
      },
      children: [
        {
          type: "Text",
          props: { fontSize: 13, fill: "#374151", width: "fill-parent" },
          children: [String(overview)],
        },
      ],
    });
  }

  for (const sec of allSections) {
    if (!sec || !sec.heading) continue;
    cardChildren.push({
      type: "AutoLayout",
      props: {
        name: `Section // ${sec.heading}`,
        direction: "vertical",
        spacing: 6,
        width: Number(width) - 56,
      },
      children: [
        {
          type: "Text",
          props: { fontSize: 14, fontWeight: "bold", fill: "#111827" },
          children: [String(sec.heading)],
        },
        {
          type: "Text",
          props: { fontSize: 12, fill: "#4B5563", width: "fill-parent" },
          children: [String(sec.body || "")],
        },
      ],
    });
  }

  if (codeSnippet) {
    cardChildren.push({
      type: "AutoLayout",
      props: {
        name: "Code Reference Block",
        direction: "vertical",
        padding: 14,
        fill: "#18181B",
        cornerRadius: 8,
        width: Number(width) - 56,
      },
      children: [
        {
          type: "Text",
          props: { fontSize: 11, fill: "#E4E4E7", width: "fill-parent" },
          children: [String(codeSnippet)],
        },
      ],
    });
  }

  const cardAst = {
    type: "AutoLayout",
    props: {
      name: `Spec // ${title}`,
      direction: "vertical",
      padding: 28,
      spacing: 20,
      fill: "#FFFFFF",
      stroke: "#E5E7EB",
      strokeWidth: 1,
      cornerRadius: 16,
      width: Number(width),
    },
    children: cardChildren,
  };

  let parentContainer = figma.currentPage;
  if (parentId) {
    const foundParent = await getNodeByIdSafe(parentId);
    if (foundParent && "appendChild" in foundParent) parentContainer = foundParent;
  } else if (targetNode && targetNode.parent && "appendChild" in targetNode.parent) {
    parentContainer = targetNode.parent;
  }

  const specCardNode = await buildNativeNodeFromJsxAst(cardAst, parentContainer);

  specCardNode.x =
    typeof x === "number"
      ? x
      : targetNode
      ? (targetNode.x ?? 0) + (targetNode.width ?? 0) + 80
      : 0;
  specCardNode.y = typeof y === "number" ? y : targetNode ? targetNode.y ?? 0 : 0;

  try {
    specCardNode.setPluginData("mcp_node_kind", "SPEC_CARD");
    specCardNode.setPluginData("markdown", compiledMarkdown);
  } catch (e) {}

  return {
    success: true,
    specCardNodeId: specCardNode.id,
    specCardName: specCardNode.name,
    x: specCardNode.x,
    y: specCardNode.y,
    width: specCardNode.width,
    height: specCardNode.height,
    boundToTargetNodeId: targetNode ? targetNode.id : null,
    compiledMarkdown,
  };
}

// ============================================================================
// BATCHING & PERFORMANCE HANDLERS (Phases 1 & 2)
// ============================================================================

const BATCH_CREATION_COMMANDS = new Set([
  "create_rectangle",
  "create_frame",
  "create_text",
  "create_ellipse",
  "create_polygon",
  "create_star",
  "create_vector",
  "create_line",
  "create_component_instance",
  "create_component_from_node",
  "create_component_set",
  "clone_node",
  "set_svg",
  "create_node_from_jsx",
  "create_code_block",
  "generate_canvas_spec_card",
  "create_section",
  "create_sticky",
  "create_shape_with_text",
  "create_connector",
  "batch_create_tree",
]);

/**
 * Recursively resolve "$ref:<stepIdOrIndex>.<path>" strings inside batch params
 */
function resolveBatchRefs(value, stepResultsByIndex, stepResultsById) {
  if (typeof value === "string") {
    const match = value.match(/^\$ref:([^.]+)\.(.+)$/);
    if (!match) return value;
    const key = match[1];
    const pathParts = match[2].split(".");
    let target = Object.prototype.hasOwnProperty.call(stepResultsById, key)
      ? stepResultsById[key]
      : /^\d+$/.test(key)
      ? stepResultsByIndex[Number(key)]
      : undefined;

    if (target === undefined) {
      throw new Error(`Unresolved batch $ref step "${key}" in "${value}"`);
    }
    for (let i = 0; i < pathParts.length; i++) {
      if (target === null || target === undefined || typeof target !== "object") {
        throw new Error(`Cannot read property "${pathParts[i]}" for batch $ref "${value}"`);
      }
      target = target[pathParts[i]];
    }
    if (target === undefined) {
      throw new Error(`Property path "${match[2]}" resolved to undefined for batch $ref "${value}"`);
    }
    return target;
  }

  if (Array.isArray(value)) {
    return value.map((item) => resolveBatchRefs(item, stepResultsByIndex, stepResultsById));
  }

  if (value && typeof value === "object") {
    const out = {};
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      out[k] = resolveBatchRefs(value[k], stepResultsByIndex, stepResultsById);
    }
    return out;
  }

  return value;
}

/**
 * Shared helper to configure Auto Layout properties on a frame/component node
 */
function applyAutoLayoutConfig(node, al) {
  if (!al || typeof al !== "object" || !("layoutMode" in node)) return;

  const rawMode = al.layoutMode || al.direction;
  if (rawMode !== undefined) {
    const modeUpper = String(rawMode).toUpperCase();
    if (modeUpper === "NONE" || modeUpper === "HORIZONTAL" || modeUpper === "VERTICAL") {
      node.layoutMode = modeUpper;
    }
  } else if (node.layoutMode === "NONE") {
    node.layoutMode = "VERTICAL";
  }

  if (node.layoutMode === "NONE") return;

  if (al.padding !== undefined) {
    if (typeof al.padding === "number") {
      node.paddingTop = al.padding;
      node.paddingRight = al.padding;
      node.paddingBottom = al.padding;
      node.paddingLeft = al.padding;
    } else if (typeof al.padding === "object") {
      node.paddingTop = Number(al.padding.top ?? al.padding.vertical ?? 0);
      node.paddingBottom = Number(al.padding.bottom ?? al.padding.vertical ?? 0);
      node.paddingLeft = Number(al.padding.left ?? al.padding.horizontal ?? 0);
      node.paddingRight = Number(al.padding.right ?? al.padding.horizontal ?? 0);
    }
  }
  if (al.paddingTop !== undefined) node.paddingTop = Number(al.paddingTop);
  if (al.paddingRight !== undefined) node.paddingRight = Number(al.paddingRight);
  if (al.paddingBottom !== undefined) node.paddingBottom = Number(al.paddingBottom);
  if (al.paddingLeft !== undefined) node.paddingLeft = Number(al.paddingLeft);

  const spacing = al.itemSpacing !== undefined ? al.itemSpacing : al.spacing;
  if (spacing !== undefined) node.itemSpacing = Number(spacing);

  if (al.counterAxisSpacing !== undefined && "counterAxisSpacing" in node) {
    node.counterAxisSpacing = Number(al.counterAxisSpacing);
  }
  if (al.primaryAxisAlignItems !== undefined) {
    node.primaryAxisAlignItems = String(al.primaryAxisAlignItems).toUpperCase();
  }
  if (al.counterAxisAlignItems !== undefined) {
    node.counterAxisAlignItems = String(al.counterAxisAlignItems).toUpperCase();
  }
  if (al.primaryAxisSizingMode !== undefined) {
    node.primaryAxisSizingMode = String(al.primaryAxisSizingMode).toUpperCase();
  }
  if (al.counterAxisSizingMode !== undefined) {
    node.counterAxisSizingMode = String(al.counterAxisSizingMode).toUpperCase();
  }
  if (al.layoutWrap !== undefined && "layoutWrap" in node) {
    node.layoutWrap = String(al.layoutWrap).toUpperCase();
  }
}

/**
 * Apply horizontal/vertical auto-layout child sizing safely AFTER appending to parent
 */
function applyChildLayoutSizing(node, spec) {
  if (!spec) return;
  if (spec.layoutSizingHorizontal !== undefined && "layoutSizingHorizontal" in node) {
    try {
      node.layoutSizingHorizontal = String(spec.layoutSizingHorizontal).toUpperCase();
    } catch (e) {}
  }
  if (spec.layoutSizingVertical !== undefined && "layoutSizingVertical" in node) {
    try {
      node.layoutSizingVertical = String(spec.layoutSizingVertical).toUpperCase();
    } catch (e) {}
  }
}

/**
 * Pre-collect all fonts declared in a batch_create_tree spec
 */
function collectTreeFonts(nodeSpec, fontMap) {
  if (!nodeSpec || typeof nodeSpec !== "object") return;
  const nodeType = String(nodeSpec.type || "FRAME").toUpperCase();
  if (nodeType === "TEXT") {
    const family = String(nodeSpec.fontFamily || nodeSpec.fontName?.family || "Inter");
    const style = String(nodeSpec.fontStyle || nodeSpec.fontName?.style || "Regular");
    fontMap.set(`${family}::${style}`, { family, style });
  }
  if (Array.isArray(nodeSpec.children)) {
    for (let i = 0; i < nodeSpec.children.length; i++) {
      collectTreeFonts(nodeSpec.children[i], fontMap);
    }
  }
}

/**
 * Recursively build nodes from a batch_create_tree spec
 */
async function buildBatchTreeNode(nodeSpec, parent, refs, counts) {
  if (!nodeSpec || typeof nodeSpec !== "object") {
    throw new Error("Invalid node specification in batch_create_tree");
  }

  const nodeType = String(nodeSpec.type || "FRAME").toUpperCase();
  let node = null;

  if (nodeType === "FRAME") {
    node = figma.createFrame();
    if (nodeSpec.fill === undefined) {
      node.fills = [];
    }
  } else if (nodeType === "TEXT") {
    node = figma.createText();
    const family = String(nodeSpec.fontFamily || nodeSpec.fontName?.family || "Inter");
    const style = String(nodeSpec.fontStyle || nodeSpec.fontName?.style || "Regular");
    try {
      await loadFontCached({ family, style });
      node.fontName = { family, style };
    } catch (e) {
      await loadFontCached({ family: "Inter", style: "Regular" });
      node.fontName = { family: "Inter", style: "Regular" };
    }
    if (nodeSpec.fontSize !== undefined) node.fontSize = Number(nodeSpec.fontSize);
    if (nodeSpec.textStyleId !== undefined && "textStyleId" in node) {
      try {
        await node.setTextStyleIdAsync(String(nodeSpec.textStyleId));
      } catch (e) {
        try {
          node.textStyleId = String(nodeSpec.textStyleId);
        } catch (e2) {}
      }
    }
    node.characters = nodeSpec.text !== undefined ? String(nodeSpec.text) : "";
    if (nodeSpec.textAlignHorizontal !== undefined) {
      node.textAlignHorizontal = String(nodeSpec.textAlignHorizontal).toUpperCase();
    }
    if (nodeSpec.lineHeight !== undefined) {
      node.lineHeight =
        typeof nodeSpec.lineHeight === "number"
          ? { value: nodeSpec.lineHeight, unit: "PIXELS" }
          : nodeSpec.lineHeight;
    }
    if (nodeSpec.letterSpacing !== undefined) {
      node.letterSpacing =
        typeof nodeSpec.letterSpacing === "number"
          ? { value: nodeSpec.letterSpacing, unit: "PIXELS" }
          : nodeSpec.letterSpacing;
    }
  } else if (nodeType === "RECTANGLE") {
    node = figma.createRectangle();
  } else if (nodeType === "ELLIPSE") {
    node = figma.createEllipse();
  } else if (nodeType === "SVG") {
    if (!nodeSpec.svg) {
      throw new Error("SVG node in batch_create_tree requires an svg string property");
    }
    node = figma.createNodeFromSvg(String(nodeSpec.svg));
  } else if (nodeType === "INSTANCE") {
    let component = null;
    if (nodeSpec.componentNodeId) {
      component = await getNodeByIdSafe(String(nodeSpec.componentNodeId));
    } else if (nodeSpec.componentKey) {
      component = await figma.importComponentByKeyAsync(String(nodeSpec.componentKey));
    }
    if (!component || typeof component.createInstance !== "function") {
      throw new Error("INSTANCE node requires a valid componentNodeId or componentKey");
    }
    node = component.createInstance();
  } else {
    throw new Error(`Unsupported node type "${nodeType}" in batch_create_tree`);
  }

  if (nodeSpec.name !== undefined) {
    node.name = String(nodeSpec.name);
  }

  // Apply Auto Layout before resizing so HUG/AUTO behaves properly
  if (nodeSpec.autoLayout) {
    applyAutoLayoutConfig(node, nodeSpec.autoLayout);
  }

  // Size
  if (
    (nodeSpec.width !== undefined || nodeSpec.height !== undefined) &&
    "resize" in node
  ) {
    const targetW = nodeSpec.width !== undefined ? Number(nodeSpec.width) : node.width;
    const targetH = nodeSpec.height !== undefined ? Number(nodeSpec.height) : node.height;
    node.resize(Math.max(1, targetW), Math.max(1, targetH));
  }

  // Fill
  if (nodeSpec.fill !== undefined && "fills" in node) {
    if (Array.isArray(nodeSpec.fill)) {
      node.fills = nodeSpec.fill;
    } else {
      const paint = parseColorInput(nodeSpec.fill);
      if (paint) node.fills = [paint];
    }
  }

  // Stroke
  if (nodeSpec.stroke !== undefined && "strokes" in node) {
    if (Array.isArray(nodeSpec.stroke)) {
      node.strokes = nodeSpec.stroke;
    } else {
      const sPaint = parseColorInput(nodeSpec.stroke);
      if (sPaint) node.strokes = [sPaint];
    }
  }
  if (nodeSpec.strokeWeight !== undefined && "strokeWeight" in node) {
    node.strokeWeight = Number(nodeSpec.strokeWeight);
  }

  // Corner radius, opacity, visibility, clipsContent, effects
  if (nodeSpec.cornerRadius !== undefined && "cornerRadius" in node) {
    node.cornerRadius = Number(nodeSpec.cornerRadius);
  }
  if (nodeSpec.opacity !== undefined && "opacity" in node) {
    node.opacity = Number(nodeSpec.opacity);
  }
  if (nodeSpec.visible !== undefined && "visible" in node) {
    node.visible = Boolean(nodeSpec.visible);
  }
  if (nodeSpec.clipsContent !== undefined && "clipsContent" in node) {
    node.clipsContent = Boolean(nodeSpec.clipsContent);
  }
  if (Array.isArray(nodeSpec.effects) && "effects" in node) {
    node.effects = nodeSpec.effects;
  }

  // Position
  if (nodeSpec.x !== undefined) node.x = Number(nodeSpec.x);
  if (nodeSpec.y !== undefined) node.y = Number(nodeSpec.y);

  // Append to parent FIRST, then apply child auto-layout sizing
  if (parent && "appendChild" in parent) {
    parent.appendChild(node);
  }
  applyChildLayoutSizing(node, nodeSpec);

  if (nodeSpec.ref !== undefined) {
    refs[String(nodeSpec.ref)] = node.id;
  }
  counts.created += 1;

  if (Array.isArray(nodeSpec.children) && "appendChild" in node) {
    for (let i = 0; i < nodeSpec.children.length; i++) {
      await buildBatchTreeNode(nodeSpec.children[i], node, refs, counts);
    }
  }

  return node;
}

/**
 * 1. batch_execute: Sequential command pipeline with $ref chaining and rollback
 */
async function batchExecute(params) {
  const {
    steps,
    stopOnError = true,
    rollbackOnError = false,
    compact = true,
    commandId,
  } = params || {};

  if (!Array.isArray(steps) || steps.length === 0) {
    throw new Error("batch_execute requires a non-empty steps array");
  }

  const prevCache = _batchNodeCache;
  _batchNodeCache = new Map();

  const stepResultsByIndex = {};
  const stepResultsById = {};
  const createdNodeIds = [];
  const results = [];
  let completedSteps = 0;
  let failedCount = 0;
  let rolledBack = false;

  try {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i] || {};
      const stepCmd = step.command;
      const stepId = step.id;

      if (!stepCmd || typeof stepCmd !== "string") {
        throw new Error(`Step ${i} is missing a valid command string`);
      }
      if (stepCmd === "batch_execute") {
        throw new Error(`Step ${i} cannot call nested batch_execute`);
      }
      if (stepCmd === "set_current_page") {
        throw new Error(`Step ${i} cannot call blocked stateful command "set_current_page"`);
      }

      try {
        const resolvedParams = resolveBatchRefs(
          step.params || {},
          stepResultsByIndex,
          stepResultsById
        );
        const rawResult = await handleCommand(stepCmd, resolvedParams);

        stepResultsByIndex[i] = rawResult;
        if (stepId) {
          stepResultsById[stepId] = rawResult;
        }

        if (
          rawResult &&
          typeof rawResult === "object" &&
          typeof rawResult.id === "string" &&
          BATCH_CREATION_COMMANDS.has(stepCmd)
        ) {
          createdNodeIds.push(rawResult.id);
        } else if (
          rawResult &&
          typeof rawResult === "object" &&
          typeof rawResult.rootId === "string"
        ) {
          createdNodeIds.push(rawResult.rootId);
        }

        let formattedResult = rawResult;
        if (compact && rawResult && typeof rawResult === "object") {
          if (typeof rawResult.id === "string") {
            formattedResult = {
              id: rawResult.id,
              name: rawResult.name,
              type: rawResult.type,
            };
          } else if (typeof rawResult.rootId === "string") {
            formattedResult = {
              rootId: rawResult.rootId,
              rootName: rawResult.rootName,
              nodesCreated: rawResult.nodesCreated,
              refs: rawResult.refs,
            };
          } else if (Array.isArray(rawResult.clones)) {
            formattedResult = {
              createdCount: rawResult.createdCount,
              cloneIds: rawResult.clones.map((c) => c.id),
            };
          }
        }

        results.push({
          index: i,
          id: stepId,
          command: stepCmd,
          ok: true,
          result: formattedResult,
        });
        completedSteps += 1;
      } catch (err) {
        failedCount += 1;
        results.push({
          index: i,
          id: stepId,
          command: stepCmd,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
        if (stopOnError) {
          break;
        }
      }

      if ((i + 1) % 10 === 0 && i + 1 < steps.length) {
        sendProgressUpdate(
          commandId || "batch_execute",
          "batch_execute",
          "in_progress",
          Math.round(((i + 1) / steps.length) * 100),
          steps.length,
          i + 1,
          `Executed ${i + 1}/${steps.length} batch steps`
        );
      }
    }

    if (failedCount > 0 && rollbackOnError && createdNodeIds.length > 0) {
      for (let j = createdNodeIds.length - 1; j >= 0; j--) {
        try {
          const n = await getNodeByIdSafe(createdNodeIds[j]);
          if (n && !n.removed && typeof n.remove === "function") {
            n.remove();
          }
        } catch (e) {}
      }
      rolledBack = true;
    }

    return {
      success: failedCount === 0,
      totalSteps: steps.length,
      completedSteps,
      failedCount,
      rolledBack,
      results,
    };
  } finally {
    _batchNodeCache = prevCache || null;
  }
}

/**
 * 2. batch_create_tree: Declarative nested JSON node builder
 */
async function batchCreateTree(params) {
  const { parentId, tree, x, y } = params || {};
  if (!parentId) throw new Error("Missing parentId parameter");
  if (!tree || typeof tree !== "object") throw new Error("Missing tree specification");

  const prevCache = _batchNodeCache;
  _batchNodeCache = new Map();

  try {
    const parent = await getNodeByIdSafe(parentId);
    if (!parent) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parent)) {
      throw new Error(`Parent node ${parentId} (${parent.type}) cannot contain child nodes`);
    }

    const fontMap = new Map();
    fontMap.set("Inter::Regular", { family: "Inter", style: "Regular" });
    collectTreeFonts(tree, fontMap);

    await Promise.all(
      Array.from(fontMap.values()).map((fontName) =>
        loadFontCached(fontName).catch(() => loadFontCached({ family: "Inter", style: "Regular" }))
      )
    );

    const refs = {};
    const counts = { created: 0 };
    const rootTreeSpec =
      x !== undefined || y !== undefined
        ? Object.assign({}, tree, {
            ...(x !== undefined ? { x } : {}),
            ...(y !== undefined ? { y } : {}),
          })
        : tree;

    const rootNode = await buildBatchTreeNode(rootTreeSpec, parent, refs, counts);

    return {
      success: true,
      rootId: rootNode.id,
      rootName: rootNode.name,
      rootType: rootNode.type,
      parentId: parent.id,
      nodesCreated: counts.created,
      refs,
    };
  } finally {
    _batchNodeCache = prevCache || null;
  }
}

/**
 * 3. batch_modify_nodes: Bulk property updater across many nodes
 */
async function batchModifyNodes(params) {
  const { updates, stopOnError = false, commandId } = params || {};
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new Error("batch_modify_nodes requires a non-empty updates array");
  }

  const prevCache = _batchNodeCache;
  _batchNodeCache = new Map();

  try {
    // Pre-load explicitly requested fontNames in parallel
    const requestedFonts = new Map();
    for (let i = 0; i < updates.length; i++) {
      const u = updates[i];
      if (u && u.fontName && u.fontName.family) {
        const key = `${u.fontName.family}::${u.fontName.style || "Regular"}`;
        requestedFonts.set(key, {
          family: u.fontName.family,
          style: u.fontName.style || "Regular",
        });
      }
    }
    if (requestedFonts.size > 0) {
      await Promise.all(
        Array.from(requestedFonts.values()).map((f) => loadFontCached(f).catch(() => {}))
      );
    }

    const results = [];
    let updatedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < updates.length; i++) {
      const u = updates[i] || {};
      try {
        if (!u.nodeId) {
          throw new Error(`Update at index ${i} is missing nodeId`);
        }
        const node = await getNodeByIdSafe(u.nodeId);
        if (!node || node.removed) {
          throw new Error(`Node not found with ID: ${u.nodeId}`);
        }

        if (u.name !== undefined) node.name = String(u.name);
        if (u.x !== undefined) node.x = Number(u.x);
        if (u.y !== undefined) node.y = Number(u.y);

        if (u.autoLayout) {
          applyAutoLayoutConfig(node, u.autoLayout);
        }

        if ((u.width !== undefined || u.height !== undefined) && "resize" in node) {
          const targetW = u.width !== undefined ? Number(u.width) : node.width;
          const targetH = u.height !== undefined ? Number(u.height) : node.height;
          node.resize(Math.max(1, targetW), Math.max(1, targetH));
        }

        if (u.fillColor !== undefined && "fills" in node) {
          if (Array.isArray(u.fillColor)) {
            node.fills = u.fillColor;
          } else {
            const fillPaint = parseColorInput(u.fillColor);
            if (!fillPaint) {
              throw new Error(`Invalid fillColor for node ${u.nodeId}`);
            }
            node.fills = [fillPaint];
          }
        }

        if (u.strokeColor !== undefined && "strokes" in node) {
          if (Array.isArray(u.strokeColor)) {
            node.strokes = u.strokeColor;
          } else {
            const strokePaint = parseColorInput(u.strokeColor);
            if (!strokePaint) {
              throw new Error(`Invalid strokeColor for node ${u.nodeId}`);
            }
            node.strokes = [strokePaint];
          }
        }

        if (u.strokeWeight !== undefined && "strokeWeight" in node) {
          node.strokeWeight = Number(u.strokeWeight);
        }
        if (u.cornerRadius !== undefined && "cornerRadius" in node) {
          node.cornerRadius = Number(u.cornerRadius);
        }
        if (u.opacity !== undefined && "opacity" in node) {
          node.opacity = Number(u.opacity);
        }
        if (u.visible !== undefined && "visible" in node) {
          node.visible = Boolean(u.visible);
        }
        if (u.clipsContent !== undefined && "clipsContent" in node) {
          node.clipsContent = Boolean(u.clipsContent);
        }

        applyChildLayoutSizing(node, u);

        // Text-specific updates
        if (node.type === "TEXT") {
          const needsFontLoad =
            u.text !== undefined ||
            u.fontSize !== undefined ||
            u.fontName !== undefined ||
            u.textAlignHorizontal !== undefined;

          if (needsFontLoad) {
            if (u.fontName && u.fontName.family) {
              const targetFont = {
                family: String(u.fontName.family),
                style: String(u.fontName.style || "Regular"),
              };
              await loadFontCached(targetFont);
              node.fontName = targetFont;
            } else if (node.fontName !== figma.mixed) {
              await loadFontCached(node.fontName);
            } else {
              const segFonts = node.getStyledTextSegments(["fontName"]);
              for (let s = 0; s < segFonts.length; s++) {
                await loadFontCached(segFonts[s].fontName);
              }
            }
          }

          if (u.textStyleId !== undefined) {
            await node.setTextStyleIdAsync(String(u.textStyleId));
          }
          if (u.fontSize !== undefined) {
            node.fontSize = Number(u.fontSize);
          }
          if (u.textAlignHorizontal !== undefined) {
            node.textAlignHorizontal = String(u.textAlignHorizontal).toUpperCase();
          }
          if (u.text !== undefined) {
            node.characters = String(u.text);
          }
        }

        updatedCount += 1;
        results.push({ nodeId: node.id, name: node.name, ok: true });
      } catch (err) {
        failedCount += 1;
        results.push({
          nodeId: u.nodeId,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
        if (stopOnError) {
          break;
        }
      }

      if ((i + 1) % 10 === 0 && i + 1 < updates.length) {
        sendProgressUpdate(
          commandId || "batch_modify_nodes",
          "batch_modify_nodes",
          "in_progress",
          Math.round(((i + 1) / updates.length) * 100),
          updates.length,
          i + 1,
          `Modified ${i + 1}/${updates.length} nodes`
        );
      }
    }

    return {
      success: failedCount === 0,
      total: updates.length,
      updatedCount,
      failedCount,
      results,
    };
  } finally {
    _batchNodeCache = prevCache || null;
  }
}

/**
 * 4. batch_delete_nodes: Bulk delete nodes by ID
 */
async function batchDeleteNodes(params) {
  const { nodeIds } = params || {};
  if (!Array.isArray(nodeIds) || nodeIds.length === 0) {
    throw new Error("batch_delete_nodes requires a non-empty nodeIds array");
  }

  let deletedCount = 0;
  const deletedIds = [];
  const notFoundIds = [];
  const errors = [];

  for (let i = 0; i < nodeIds.length; i++) {
    const id = nodeIds[i];
    try {
      const node = await getNodeByIdSafe(id);
      if (!node || node.removed) {
        notFoundIds.push(id);
        continue;
      }
      node.remove();
      deletedCount += 1;
      deletedIds.push(id);
    } catch (err) {
      errors.push({
        nodeId: id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    success: errors.length === 0,
    requested: nodeIds.length,
    deletedCount,
    deletedIds,
    notFoundIds,
    errors,
  };
}

/**
 * Recursively find descendant TEXT nodes inside a container for textOverrides
 */
function findTextNodesByName(root, targetMap) {
  if (!root) return;
  if (root.type === "TEXT" && !targetMap.has(root.name)) {
    targetMap.set(root.name, root);
  }
  if ("children" in root && Array.isArray(root.children)) {
    for (let i = 0; i < root.children.length; i++) {
      findTextNodesByName(root.children[i], targetMap);
    }
  }
}

/**
 * 5. batch_clone_and_place: Clone a node N times into parentId with overrides
 */
async function batchCloneAndPlace(params) {
  const { sourceNodeId, parentId, items, commandId } = params || {};
  if (!sourceNodeId) throw new Error("Missing sourceNodeId parameter");
  if (!parentId) throw new Error("Missing parentId parameter");
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("batch_clone_and_place requires a non-empty items array");
  }

  const prevCache = _batchNodeCache;
  _batchNodeCache = new Map();

  try {
    const sourceNode = await getNodeByIdSafe(sourceNodeId);
    if (!sourceNode || sourceNode.removed) {
      throw new Error(`Source node not found with ID: ${sourceNodeId}`);
    }
    if (typeof sourceNode.clone !== "function") {
      throw new Error(`Node ${sourceNodeId} does not support clone()`);
    }

    const parent = await getNodeByIdSafe(parentId);
    if (!parent || parent.removed) {
      throw new Error(`Parent node not found with ID: ${parentId}`);
    }
    if (!("appendChild" in parent)) {
      throw new Error(`Parent node ${parentId} (${parent.type}) cannot contain child nodes`);
    }

    const clones = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i] || {};
      const clone = sourceNode.clone();
      parent.appendChild(clone);

      if (item.name !== undefined) clone.name = String(item.name);
      if (item.x !== undefined) clone.x = Number(item.x);
      if (item.y !== undefined) clone.y = Number(item.y);

      if ((item.width !== undefined || item.height !== undefined) && "resize" in clone) {
        const w = item.width !== undefined ? Number(item.width) : clone.width;
        const h = item.height !== undefined ? Number(item.height) : clone.height;
        clone.resize(Math.max(1, w), Math.max(1, h));
      }

      if (
        item.variantProperties &&
        typeof item.variantProperties === "object" &&
        clone.type === "INSTANCE" &&
        typeof clone.setProperties === "function"
      ) {
        clone.setProperties(item.variantProperties);
      }

      if (item.textOverrides && typeof item.textOverrides === "object") {
        const textMap = new Map();
        findTextNodesByName(clone, textMap);
        const overrideNames = Object.keys(item.textOverrides);
        for (let t = 0; t < overrideNames.length; t++) {
          const textLayerName = overrideNames[t];
          const textNode = textMap.get(textLayerName);
          if (textNode) {
            if (textNode.fontName !== figma.mixed) {
              await loadFontCached(textNode.fontName);
            } else {
              const segFonts = textNode.getStyledTextSegments(["fontName"]);
              for (let s = 0; s < segFonts.length; s++) {
                await loadFontCached(segFonts[s].fontName);
              }
            }
            textNode.characters = String(item.textOverrides[textLayerName]);
          }
        }
      }

      clones.push({
        id: clone.id,
        name: clone.name,
        x: clone.x,
        y: clone.y,
      });

      if ((i + 1) % 10 === 0 && i + 1 < items.length) {
        sendProgressUpdate(
          commandId || "batch_clone_and_place",
          "batch_clone_and_place",
          "in_progress",
          Math.round(((i + 1) / items.length) * 100),
          items.length,
          i + 1,
          `Cloned ${i + 1}/${items.length} items`
        );
      }
    }

    return {
      success: true,
      sourceNodeId: sourceNode.id,
      parentId: parent.id,
      createdCount: clones.length,
      clones,
    };
  } finally {
    _batchNodeCache = prevCache || null;
  }
}
