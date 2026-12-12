/** 画面中央に具体的なエラーを出す。握りつぶさずコンソールにも残す */
export function showFatalError(element: HTMLElement, context: string, error: unknown): void {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  element.textContent = `${context}\n${detail}`;
  element.hidden = false;
  console.error(context, error);
}
