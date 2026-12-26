type Props = Record<string, unknown>
type Child = Node | string | null
const present = (c: Child): c is Node | string => c !== null && c !== ''

/** Tiny element builder. Text is always set as text, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v as string
    else if (k === 'role') el.setAttribute(k, v as string)
    else (el as unknown as Props)[k] = v
  }
  el.append(...children.filter(present))
  return el
}
