import { Layers, Node, UITransform } from 'cc';

/**
 * Creates a 2D UI Node on `Layers.Enum.UI_2D` (required so the 2D Canvas Camera
 * renders dynamically spawned nodes) and optionally configures `UITransform`.
 */
export function createUINode(
  name: string,
  width?: number,
  height?: number,
): Node {
  const node = new Node(name);
  node.layer = Layers.Enum.UI_2D;
  if (width !== undefined && height !== undefined) {
    node.addComponent(UITransform).setContentSize(width, height);
  }
  return node;
}

/**
 * Recursively assigns `Layers.Enum.UI_2D` to a node and all descendants.
 */
export function ensureUILayerRecursive(root: Node): void {
  root.layer = Layers.Enum.UI_2D;
  for (const child of root.children) {
    ensureUILayerRecursive(child);
  }
}
