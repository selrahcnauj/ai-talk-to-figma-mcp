import { EffectSchema } from "../../src/talk_to_figma_mcp/tools/modification-tools";
import {
  MOTION_PROPERTY_FIELDS,
  MOTION_EFFECT_FIELDS,
} from "../../src/talk_to_figma_mcp/tools/motion-tools";
import { SPEC_CATEGORY_COLORS } from "../../src/talk_to_figma_mcp/tools/code-spec-tools";

describe("EffectSchema (shadows, blurs, glass, noise, texture, shader)", () => {
  test("accepts DROP_SHADOW with showShadowBehindNode", () => {
    const parsed = EffectSchema.parse({
      type: "DROP_SHADOW",
      color: { r: 0, g: 0, b: 0, a: 0.25 },
      offset: { x: 0, y: 4 },
      radius: 12,
      spread: 0,
      showShadowBehindNode: true,
    });
    expect(parsed.type).toBe("DROP_SHADOW");
    expect(parsed.showShadowBehindNode).toBe(true);
  });

  test("accepts progressive LAYER_BLUR", () => {
    const parsed = EffectSchema.parse({
      type: "LAYER_BLUR",
      blurType: "PROGRESSIVE",
      radius: 20,
      startRadius: 2,
      startOffset: { x: 0, y: 0 },
      endOffset: { x: 0, y: 1 },
    });
    expect(parsed.blurType).toBe("PROGRESSIVE");
  });

  test("accepts GLASS effect", () => {
    const parsed = EffectSchema.parse({
      type: "GLASS",
      lightIntensity: 0.7,
      lightAngle: 120,
      refraction: 0.4,
      depth: 12,
      dispersion: 0.3,
      radius: 8,
    });
    expect(parsed.type).toBe("GLASS");
    expect(parsed.depth).toBe(12);
  });

  test("accepts NOISE effect subtypes", () => {
    const parsed = EffectSchema.parse({
      type: "NOISE",
      noiseType: "DUOTONE",
      color: { r: 0, g: 0, b: 0, a: 0.2 },
      secondaryColor: { r: 1, g: 1, b: 1, a: 0.2 },
      noiseSizeVector: { x: 4, y: 8 },
      density: 0.6,
    });
    expect(parsed.type).toBe("NOISE");
    expect(parsed.noiseType).toBe("DUOTONE");
  });

  test("accepts TEXTURE effect", () => {
    const parsed = EffectSchema.parse({
      type: "TEXTURE",
      noiseSize: 6,
      radius: 3,
      clipToShape: false,
    });
    expect(parsed.type).toBe("TEXTURE");
    expect(parsed.clipToShape).toBe(false);
  });

  test("accepts SHADER effect with property overrides", () => {
    const parsed = EffectSchema.parse({
      type: "SHADER",
      id: "shader-123",
      properties: { scale: 1.5, tint: { r: 0.2, g: 0.5, b: 1 } },
    });
    expect(parsed.type).toBe("SHADER");
    expect(parsed.id).toBe("shader-123");
  });

  test("rejects unsupported effect type", () => {
    expect(() => EffectSchema.parse({ type: "UNKNOWN_EFFECT" })).toThrow();
  });
});

describe("Motion & Spec constants", () => {
  test("MOTION_PROPERTY_FIELDS includes new Figma Motion properties", () => {
    expect(MOTION_PROPERTY_FIELDS).toContain("BORDER_TOP_WEIGHT");
    expect(MOTION_PROPERTY_FIELDS).toContain("STACK_COUNTER_SPACING");
    expect(MOTION_PROPERTY_FIELDS).toContain("GRID_ROW_GAP");
    expect(MOTION_PROPERTY_FIELDS).toContain("GRID_COLUMN_GAP");
    expect(MOTION_PROPERTY_FIELDS).toContain("TRANSLATION_XY");
    expect(MOTION_PROPERTY_FIELDS).toContain("SCALE_XY");
    expect(MOTION_PROPERTY_FIELDS).toContain("PATH_TRIM_START");
    expect(MOTION_PROPERTY_FIELDS).toContain("PATH_TRIM_END");
  });

  test("MOTION_EFFECT_FIELDS includes glass and noise fields", () => {
    expect(MOTION_EFFECT_FIELDS).toContain("REFRACTION_RADIUS");
    expect(MOTION_EFFECT_FIELDS).toContain("SPECULAR_ANGLE");
    expect(MOTION_EFFECT_FIELDS).toContain("CHROMATIC_ABERRATION");
    expect(MOTION_EFFECT_FIELDS).toContain("NOISE_SIZE_X");
    expect(MOTION_EFFECT_FIELDS).toContain("NOISE_SIZE_Y");
    expect(MOTION_EFFECT_FIELDS).toContain("DENSITY");
    expect(MOTION_EFFECT_FIELDS).toContain("SECONDARY_COLOR");
  });

  test("SPEC_CATEGORY_COLORS are lowercase to match Figma AnnotationCategoryColor", () => {
    for (const c of SPEC_CATEGORY_COLORS) {
      expect(c).toBe(c.toLowerCase());
    }
    expect(SPEC_CATEGORY_COLORS).toContain("blue");
  });
});
