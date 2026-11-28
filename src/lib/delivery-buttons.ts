export interface CopyButtonItem {
  label: string;
  value: string;
}

/**
 * Monta os botões de cópia rápida ("Copiar E-mail" e, condicionalmente, "Copiar Senha")
 * para mensagens de entrega de acesso no CRM.
 *
 * Regras:
 * - "Copiar E-mail": incluído sempre que houver um e-mail válido.
 * - "Copiar Senha": incluído somente quando o método não for 'link', a senha não for
 *   vazia/'NA'/'N/A', o template usar a variável {senha}/{password} e o texto não
 *   indicar "acesso via código".
 */
export function buildDeliveryCopyButtons({
  email,
  password,
  template,
  formattedMessage,
  deliveryMethod,
}: {
  email?: string | string[] | null;
  password?: string | null;
  template?: string | null;
  formattedMessage?: string | null;
  deliveryMethod?: string | null;
}): CopyButtonItem[] {
  const rawEmail = Array.isArray(email)
    ? email.map((e) => (e || '').trim()).filter(Boolean).join(', ')
    : (email || '').trim();

  const buttons: CopyButtonItem[] = [];

  if (rawEmail && rawEmail.toUpperCase() !== 'N/A' && rawEmail.toUpperCase() !== 'NA') {
    buttons.push({
      label: 'Copiar E-mail',
      value: rawEmail,
    });
  }

  const cleanPass = (password || '').trim();
  const hasValidPassword =
    cleanPass.length > 0 &&
    cleanPass.toUpperCase() !== 'NA' &&
    cleanPass.toUpperCase() !== 'N/A';

  const tmpl = template || '';
  const msg = formattedMessage || '';
  const templateHasPasswordVar = /\{(senha|password)\}/i.test(tmpl);
  const hasAccessViaCode =
    /acesso\s+via\s+c[oó]digo/i.test(tmpl) ||
    /acesso\s+via\s+c[oó]digo/i.test(msg);

  if (
    deliveryMethod !== 'link' &&
    hasValidPassword &&
    templateHasPasswordVar &&
    !hasAccessViaCode
  ) {
    buttons.push({
      label: 'Copiar Senha',
      value: cleanPass,
    });
  }

  return buttons;
}
