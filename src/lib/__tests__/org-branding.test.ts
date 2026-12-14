import { describe, expect, it } from "vitest";
import {
  getOrgMonogram,
  inferImageContentTypeFromName,
  isValidOrgBrandingUrl,
  normalizeOptionalImageUrl,
  resolveOrgBrandingDisplayUrl,
} from "@/lib/org-branding";
import { validateContentUpload } from "@/lib/upload-rules";

describe("Organization branding helpers", () => {
  it("normalizes pasted image URLs while preserving storage schemes", () => {
    expect(normalizeOptionalImageUrl("")).toBe("");
    expect(normalizeOptionalImageUrl("cdn.college.edu/logo.png")).toBe(
      "https://cdn.college.edu/logo.png"
    );
    expect(normalizeOptionalImageUrl("https://cdn.college.edu/banner.webp")).toBe(
      "https://cdn.college.edu/banner.webp"
    );
    expect(
      normalizeOptionalImageUrl("local://orgs/org_1/abc12345-logo.png")
    ).toBe("local://orgs/org_1/abc12345-logo.png");
    expect(
      normalizeOptionalImageUrl("s3://orgs/org_1/abc12345-banner.jpg")
    ).toBe("s3://orgs/org_1/abc12345-banner.jpg");
  });

  it("validates org-scoped storage URLs and rejects cross-org or unsafe schemes", () => {
    expect(isValidOrgBrandingUrl("org_1", null)).toBe(true);
    expect(isValidOrgBrandingUrl("org_1", "")).toBe(true);
    expect(
      isValidOrgBrandingUrl("org_1", "https://example.com/college-logo.png")
    ).toBe(true);
    expect(
      isValidOrgBrandingUrl("org_1", "local://orgs/org_1/99ab-crest.png")
    ).toBe(true);
    expect(
      isValidOrgBrandingUrl("org_1", "s3://orgs/org_1/99ab-campus-banner.webp")
    ).toBe(true);

    // Cross-organization and unsafe schemes must fail
    expect(
      isValidOrgBrandingUrl("org_1", "local://orgs/org_2/99ab-crest.png")
    ).toBe(false);
    expect(
      isValidOrgBrandingUrl("org_1", "s3://orgs/org_1/../secret.png")
    ).toBe(false);
    expect(isValidOrgBrandingUrl("org_1", "javascript:alert(1)")).toBe(false);
    expect(
      isValidOrgBrandingUrl("org_1", "data:image/svg+xml,<svg></svg>")
    ).toBe(false);
  });

  it("resolves internal storage keys and external URLs for display", () => {
    expect(resolveOrgBrandingDisplayUrl("org_1", null, "logo")).toBeNull();
    expect(
      resolveOrgBrandingDisplayUrl(
        "org_1",
        "https://cdn.example.edu/banner.jpg",
        "banner"
      )
    ).toBe("https://cdn.example.edu/banner.jpg");
    expect(
      resolveOrgBrandingDisplayUrl(
        "org_1",
        "s3://orgs/org_1/a1b2c3d4e5f60708-logo.png",
        "logo"
      )
    ).toBe("/api/org/org_1/branding/logo?v=a1b2c3d4e5f60708");
    expect(
      resolveOrgBrandingDisplayUrl(
        "org_1",
        "local://orgs/org_1/deadbeef12345678-banner.webp",
        "banner"
      )
    ).toBe("/api/org/org_1/branding/banner?v=deadbeef12345678");
  });

  it("validates ORG_LOGO and ORG_BANNER uploads and MIME types", () => {
    expect(
      validateContentUpload({
        contentType: "ORG_LOGO",
        fileName: "college-logo.png",
        mimeType: "image/png",
        sizeBytes: 250_000,
        maxUploadMb: 25,
      })
    ).toEqual({ valid: true });

    expect(
      validateContentUpload({
        contentType: "ORG_BANNER",
        fileName: "campus-hero.webp",
        mimeType: "image/webp",
        sizeBytes: 1_500_000,
        maxUploadMb: 25,
      })
    ).toEqual({ valid: true });

    expect(
      validateContentUpload({
        contentType: "ORG_LOGO",
        fileName: "evil.svg",
        mimeType: "image/svg+xml",
        sizeBytes: 1024,
        maxUploadMb: 25,
      }).valid
    ).toBe(false);

    expect(inferImageContentTypeFromName("banner.jpeg")).toBe("image/jpeg");
    expect(inferImageContentTypeFromName("crest.PNG")).toBe("image/png");
    expect(getOrgMonogram("CMR Technical Campus")).toBe("CT");
    expect(getOrgMonogram("Benchroom")).toBe("BE");
  });
});
