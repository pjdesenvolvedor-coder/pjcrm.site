/**
 * /api/send-delivery
 *
 * Envio de mensagem de entrega de acesso com botões de cópia.
 * Usa EXATAMENTE a mesma lógica comprovada do /api/send-group-message:
 * - /send/menu com choices no formato "Label|copy:valor" (sem campo "buttons")
 * - Fallback para /send/text se /send/menu retornar 4xx
 */
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function formatPhoneWith55(phone: string): string {
  if (!phone) return '';
  let digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (!digits.startsWith('55') && (digits.length === 10 || digits.length === 11)) {
    digits = '55' + digits;
  }
  return digits;
}

function cleanServerUrl(url?: string): string {
  let cleaned = (url || '').trim();
  if (!cleaned) cleaned = 'https://travelflow.uazapi.com';
  if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
    cleaned = `https://${cleaned}`;
  }
  if (cleaned.endsWith('/')) cleaned = cleaned.slice(0, -1);
  return cleaned;
}

interface CopyButton {
  label: string;
  value: string;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const {
      message,
      phoneNumber,
      token,
      fallbackToken,
      copyButtons,
    }: {
      message: string;
      phoneNumber: string;
      token: string;
      fallbackToken?: string;
      copyButtons?: CopyButton[];
    } = body;

    if (!message || !phoneNumber || !token) {
      return NextResponse.json(
        { error: 'message, phoneNumber e token são obrigatórios' },
        { status: 400 }
      );
    }

    const number = formatPhoneWith55(phoneNumber);
    const baseUrl = cleanServerUrl('https://travelflow.uazapi.com');
    const finalMessage = String(message).trim();

    const validButtons = Array.isArray(copyButtons)
      ? copyButtons.filter((b) => b?.label?.trim() && b?.value?.trim())
      : [];

    // Monta choices no formato exato do send-group-message: "Label|copy:valor"
    const choices: string[] = validButtons.map(
      (b) => `${b.label.trim()}|copy:${b.value.trim()}`
    );

    const hasButtons = choices.length > 0;
    let uazapiRes: Response;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    try {
      if (hasButtons) {
        // Mesmo payload do send-group-message: só choices, sem campo "buttons"
        const menuPayload = {
          number,
          type: 'button',
          text: finalMessage,
          choices,
        };

        console.log(`[send-delivery] /send/menu → ${number} choices=${JSON.stringify(choices)}`);

        uazapiRes = await fetch(`${baseUrl}/send/menu`, {
          method: 'POST',
          headers: {
            token,
            apikey: token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(menuPayload),
          signal: controller.signal,
        });

        // Se token principal falhou com 4xx de auth, tenta fallbackToken
        if (!uazapiRes.ok && (uazapiRes.status === 401 || uazapiRes.status === 403) && fallbackToken && fallbackToken !== token) {
          console.log(`[send-delivery] Auth falhou, tentando fallbackToken em /send/menu`);
          uazapiRes = await fetch(`${baseUrl}/send/menu`, {
            method: 'POST',
            headers: {
              token: fallbackToken,
              apikey: fallbackToken,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify(menuPayload),
            signal: controller.signal,
          });
        }

        // Se /send/menu falhou com 4xx (não suportado), fallback para texto simples
        if (!uazapiRes.ok && uazapiRes.status >= 400 && uazapiRes.status < 500) {
          const menuErr = await uazapiRes.text().catch(() => '');
          console.warn(`[send-delivery] /send/menu retornou ${uazapiRes.status}: ${menuErr} → fallback /send/text`);

          const activeToken = (uazapiRes.status === 401 || uazapiRes.status === 403) && fallbackToken ? fallbackToken : token;
          uazapiRes = await fetch(`${baseUrl}/send/text`, {
            method: 'POST',
            headers: {
              token: activeToken,
              apikey: activeToken,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({ number, text: finalMessage }),
            signal: controller.signal,
          });
        }
      } else {
        // Sem botões: texto simples direto
        console.log(`[send-delivery] /send/text → ${number} (sem botões)`);
        const activeToken = token;
        uazapiRes = await fetch(`${baseUrl}/send/text`, {
          method: 'POST',
          headers: {
            token: activeToken,
            apikey: activeToken,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ number, text: finalMessage }),
          signal: controller.signal,
        });

        if (!uazapiRes.ok && (uazapiRes.status === 401 || uazapiRes.status === 403) && fallbackToken && fallbackToken !== token) {
          uazapiRes = await fetch(`${baseUrl}/send/text`, {
            method: 'POST',
            headers: {
              token: fallbackToken,
              apikey: fallbackToken,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({ number, text: finalMessage }),
            signal: controller.signal,
          });
        }
      }
    } finally {
      clearTimeout(timeoutId);
    }

    const resText = await uazapiRes.text().catch(() => '');
    let responseData: any = {};
    try { responseData = JSON.parse(resText); } catch { responseData = { message: resText }; }

    if (!uazapiRes.ok) {
      console.error(`[send-delivery] UAZAPI falhou ${uazapiRes.status}: ${resText}`);
      return NextResponse.json(
        { success: false, error: responseData?.error || responseData?.message || `UAZAPI ${uazapiRes.status}`, details: responseData },
        { status: uazapiRes.status }
      );
    }

    console.log(`[send-delivery] ✅ OK status=${uazapiRes.status} buttons=${choices.length}`);
    return NextResponse.json({ success: true, buttons: choices.length, data: responseData });

  } catch (error: any) {
    console.error('[send-delivery] Erro interno:', error?.message || error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Erro interno' },
      { status: 500 }
    );
  }
}
