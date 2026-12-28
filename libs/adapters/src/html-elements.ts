import type { DefaultTreeAdapterTypes } from 'parse5'

type ParentNode = DefaultTreeAdapterTypes.ParentNode
type ChildNode = DefaultTreeAdapterTypes.ChildNode
type Element = DefaultTreeAdapterTypes.Element

/**
 * Every node below `root`, in document order.
 *
 * The stack is explicit because the depth of a fetched page is up to whoever
 * wrote it, and recursion would let them overflow ours.
 */
function* descendants(root: ParentNode): Generator<ChildNode> {
  const stack = root.childNodes.toReversed()
  for (let node = stack.pop(); node; node = stack.pop()) {
    yield node
    if ('childNodes' in node) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) {
        stack.push(node.childNodes[i])
      }
    }
  }
}

/** Every element below `root`, in document order. */
export function* elementsIn(root: ParentNode): Generator<Element> {
  for (const node of descendants(root)) {
    if ('tagName' in node) yield node
  }
}

/** The text of `root` and everything below it. */
export function textOf(root: ParentNode): string {
  let text = ''
  for (const node of descendants(root)) {
    if (node.nodeName === '#text' && 'value' in node) text += node.value
  }
  return text
}
