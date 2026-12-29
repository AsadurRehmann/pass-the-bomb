// Copies text, and says honestly whether it worked. The clipboard is missing
// on plain http (a laptop on the class Wi-Fi) and can be blocked elsewhere, so
// there is an older way to fall back on.
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return oldWay(text);
  }
}

function oldWay(text: string) {
  const back = document.activeElement as HTMLElement | null;
  const box = document.createElement('textarea');
  box.value = text;
  box.setAttribute('readonly', ''); // no keyboard on phones
  Object.assign(box.style, { position: 'fixed', top: '0', left: '0', fontSize: '16px', opacity: '0' });
  document.body.append(box);
  try {
    box.select();
    box.setSelectionRange(0, text.length); // iOS needs this
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    box.remove();
    back?.focus?.();
  }
}
