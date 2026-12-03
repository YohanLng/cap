/**
 * Copie dans le presse-papiers, uniquement à la suite d'une action explicite (clic).
 * Renvoie une erreur lisible si le navigateur refuse l'accès.
 */
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* on tente la méthode de secours ci-dessous */
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    ta.value = '';
    ta.remove();
  }
  if (!ok) throw new Error('Le navigateur a refusé l’accès au presse-papiers. Autorisez-le ou copiez manuellement.');
}

/** Lecture (bouton « Coller ») : peut être refusée ; l'utilisateur colle alors lui-même. */
export async function readText(): Promise<string> {
  if (!navigator.clipboard?.readText) throw new Error('Lecture du presse-papiers indisponible : collez le texte dans le champ (Ctrl+V ou appui long).');
  return navigator.clipboard.readText();
}
