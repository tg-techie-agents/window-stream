export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error('missing element #' + id);
  return e as T;
};
export const msgOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function setStatus(el: HTMLElement, text: string, kind?: 'ok' | 'bad'): void {
  el.textContent = text;
  el.className = 'status' + (kind ? ' ' + kind : '');
}
