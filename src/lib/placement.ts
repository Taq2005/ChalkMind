import type { Box, Editor, TLShapeId } from 'tldraw'
import { Box as TLBox } from 'tldraw'

/**
 * Find a free spot for a new shape of the given size, preferring the right of
 * `anchor`, then below it, then further out. Never overlaps existing shapes.
 */
export function findFreeSpot(
  editor: Editor,
  anchor: Box,
  size: { w: number; h: number },
  ignore: TLShapeId[] = [],
  gap = 56,
): { x: number; y: number } {
  const others = editor
    .getCurrentPageShapes()
    .filter((s) => !ignore.includes(s.id))
    .map((s) => editor.getShapePageBounds(s))
    .filter((b): b is Box => !!b)

  const free = (x: number, y: number) => {
    const probe = new TLBox(x - 12, y - 12, size.w + 24, size.h + 24)
    return !others.some((b) => b.collides(probe))
  }

  const candidates: { x: number; y: number }[] = []
  for (let ring = 0; ring < 6; ring++) {
    const off = ring * (size.h + gap)
    candidates.push(
      { x: anchor.maxX + gap, y: anchor.y + off },
      { x: anchor.x + off * 0, y: anchor.maxY + gap + off },
      { x: anchor.maxX + gap + ring * (size.w + gap), y: anchor.maxY + gap },
    )
  }
  return candidates.find((c) => free(c.x, c.y)) ?? { x: anchor.maxX + gap, y: anchor.maxY + gap }
}
