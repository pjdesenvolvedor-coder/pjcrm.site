/**
 * /api/send-delivery
 *
 * Rota dedicada para envio de mensagens de entrega de acesso com botões de cópia.
 * Usa o formato exato validado pela UAZAPI: /send/menu com choices "Label|copy:valor"
 * e buttons [{ type: 'COPY', text, id }].
 *
 * Se /send/menu falhar, faz fallback para /send/text automaticamente.
 */
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function formatPhoneWith55(phone: string): string {
  if (!phone) return '';
  let digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (!digits.startsWith('55') && (digits.length === 10 || digits.length === 11)) {
    digits = '55' + digits;
  }
  return digits;
}

interface CopyButton {
  label: string;
  value: string;
}

async function uazapiPost(url: string, token: string, payload: Record<string, unknown>) {
  return fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      token,
      apikey: token,
    },
    body: JSON.stringify(payload),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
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
    const BASE = 'https://travelflow.uazapi.com';

    const validButtons = Array.isArray(copyButtons)
      ? copyButtons.filter((b) => b?.label?.trim() && b?.value?.trim())
      : [];

    // --- Tenta envio com botões de cópia via /send/menu ---
    if (validButtons.length > 0) {
      const menuPayload = {
        number,
        type: 'button',
        text: message,
        choices: validButtons.map((b) => `${b.label.trim()}|copy:${b.value.trim()}`),
        buttons: validButtons.map((b) => ({
          type: 'COPY',
          text: b.label.trim(),
          id: b.value.trim(),
        })),
      };

      console.log(`[send-delivery] /send/menu → ${number} com ${validButtons.length} botão(ões)`);

      let menuRes = await uazapiPost(`${BASE}/send/menu`, token, menuPayload);

      // Tenta fallbackToken se auth falhar
      if (!menuRes.ok && (menuRes.status === 401 || menuRes.status === 403) && fallbackToken && fallbackToken !== token) {
        console.log(`[send-delivery] Auth falhou, tentando fallbackToken em /send/menu`);
        menuRes = await uazapiPost(`${BASE}/send/menu`, fallbackToken, menuPayload);
      }

      if (menuRes.ok) {
        console.log(`[send-delivery] /send/menu OK ✅`);
        return NextResponse.json({ success: true, endpoint: '/send/menu', buttons: validButtons.length });
      }

      const menuErr = await menuRes.text().catch(() => '');
      console.warn(`[send-delivery] /send/menu falhou (${menuRes.status}): ${menuErr} → fallback /send/text`);
    }

    // --- Fallback: texto simples via /send/text ---
    const textPayload = { number, text: message };
    let textRes = await uazapiPost(`${BASE}/send/text`, token, textPayload);

    if (!textRes.ok && (textRes.status === 401 || textRes.status === 403) && fallbackToken && fallbackToken !== token) {
      console.log(`[send-delivery] Auth falhou em /send/text, tentando fallbackToken`);
      textRes = await uazapiPost(`${BASE}/send/text`, fallbackToken, textPayload);
    }

    if (!textRes.ok) {
      const errTxt = await textRes.text().catch(() => '');
      console.error(`[send-delivery] /send/text falhou (${textRes.status}): ${errTxt}`);
      return NextResponse.json(
        { success: false, error: `UAZAPI retornou ${textRes.status}`, details: errTxt },
        { status: textRes.status }
      );
    }

    console.log(`[send-delivery] /send/text OK ✅`);
    return NextResponse.json({ success: true, endpoint: '/send/text', buttons: 0 });

  } catch (err: any) {
    console.error('[send-delivery] Erro interno:', err?.message || err);
    return NextResponse.json(
      { success: false, error: 'Erro interno', details: err?.message },
      { status: 500 }
    );
  }
}
