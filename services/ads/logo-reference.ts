async function loadSharp() {
  const mod = await import("sharp")
  return mod.default
}

/**
 * Inspect opaque pixels of a brand logo to determine if the mark is dark or light.
 * Dark wordmarks need a light material field; light marks need a dark material field.
 */
export async function brandLogoInk(logo: Buffer): Promise<"dark" | "light"> {
  try {
    const sharp = await loadSharp()
    const { data } = await sharp(logo).ensureAlpha().raw().toBuffer({
      resolveWithObject: true,
    })
    let ink = 0
    let count = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 16) continue
      ink += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
      count += 1
    }
    if (!count) return "dark"
    return ink / count < 128 ? "dark" : "light"
  } catch (err) {
    console.warn("[ads] brandLogoInk fallback (sharp unavailable):", err)
    return "dark"
  }
}

/**
 * Transparent logos vanish when an image model flattens transparency onto black.
 * Flatten the logo onto a clean contrasting canvas (white for dark marks, black for light marks)
 * and tell the image model that the plain background rectangle is NOT part of the logo.
 */
export async function presentLogoReference(
  logo: Buffer,
): Promise<{ bytes: Buffer; mimeType: string; ink: "dark" | "light" }> {
  const ink = await brandLogoInk(logo)
  try {
    const sharp = await loadSharp()
    const background =
      ink === "dark"
        ? { r: 255, g: 255, b: 255, alpha: 1 }
        : { r: 0, g: 0, b: 0, alpha: 1 }
    const bytes = await sharp(logo).flatten({ background }).png().toBuffer()
    return { bytes, mimeType: "image/png", ink }
  } catch (err) {
    console.warn("[ads] presentLogoReference fallback (sharp unavailable):", err)
    return { bytes: logo, mimeType: "image/png", ink }
  }
}
