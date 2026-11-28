export interface CopyButtonItem {
  label: string;
  value: string;
}

/**
 * Monta os botões de cópia rápida para mensagens de entrega de acesso no CRM.
 *
 * Regras:
 * - "Copiar E-mail": incluído quando houver e-mail válido (não vazio, não N/A).
 * - "Copiar Senha": incluído quando não for 'link', a senha for válida e não
 *   for marcada como "ACESSO VIA CODIGO" (caso Netflix/sem senha).
 * - Se nenhum botão for gerado (ex: Netflix sem e-mail cadastrado),
 *   retorna array vazio → mensagem enviada como texto simples (correto).
 */
export function buildDeliveryCopyButtons({
  email,
  password,
  deliveryMethod,
  formattedMessage,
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

  const INVALID_VALUES = ['', 'n/a', 'na', 'N/A', 'NA', 'null', 'undefined'];
  const isInvalid = (v: string) => INVALID_VALUES.includes(v.trim().toLowerCase()) || v.trim() === '';

  // Botão de e-mail: só adiciona se houver e-mail real
  if (rawEmail && !isInvalid(rawEmail)) {
    buttons.push({
      label: 'Copiar E-mail',
      value: rawEmail,
    });
  }

  // Botão de senha: não adiciona se for método link, se senha for inválida,
  // ou se a mensagem formatada indicar "acesso via código" (caso Netflix)
  const cleanPass = (password || '').trim();
  const hasValidPassword = cleanPass.length > 0 && !isInvalid(cleanPass);
  const isAccessViaCode = /acesso\s+via\s+c[oó]digo/i.test(formattedMessage || '');

  if (
    deliveryMethod !== 'link' &&
    hasValidPassword &&
    !isAccessViaCode
  ) {
    buttons.push({
      label: 'Copiar Senha',
      value: cleanPass,
    });
  }

  return buttons;
}
