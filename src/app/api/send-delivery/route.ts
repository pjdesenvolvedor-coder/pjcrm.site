/**
 * /api/send-delivery
 *
 * Envio de mensagem de entrega de acesso com botões de cópia via UAZAPI.
 * Tenta os formatos suportados pelo /send/menu em ordem e registra o retorno
 * de cada tentativa antes de recorrer ao fallback /send/text.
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

function isValidCredential(val?: string | null): boolean {
  const clean = (val || '').trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  return !['n/a', 'na', 'null', 'undefined', 'acesso via codigo', 'acesso via código'].includes(lower);
}

async function postUazapi(url: string, token: string, payload: Record<string, unknown>) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        token,
        apikey: token,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await res.text().catch(() => '');
    return { ok: res.ok, status: res.status, text };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const {
      message,
      phoneNumber,
      token,
      email,
      password,
    }: {
      message: string;
      phoneNumber: string;
      token: string;
      email?: string;
      password?: string;
    } = body;

    if (!message || !phoneNumber || !token) {
      return NextResponse.json(
        { error: 'message, phoneNumber e token são obrigatórios' },
        { status: 400 }
      );
    }

    const baseUrl = 'https://travelflow.uazapi.com';
    const number = formatPhoneWith55(phoneNumber);
    const finalMessage = String(message).trim();

    const cleanEmail = (email || '').trim();
    const cleanPassword = (password || '').trim();
    const hasAccessViaCode = /acesso\s+via\s+c[oó]digo/i.test(finalMessage);

    const items: Array<{ label: string; value: string }> = [];
    if (isValidCredential(cleanEmail)) {
      items.push({ label: 'Copiar E-mail', value: cleanEmail });
    }
    if (!hasAccessViaCode && isValidCredential(cleanPassword)) {
      items.push({ label: 'Copiar Senha', value: cleanPassword });
    }

    const attempts: Array<{ format: string; status: number; body: string }> = [];

    if (items.length > 0) {
      const choices = items.map((i) => `${i.label}|copy:${i.value}`);
      const buttons = items.map((i) => ({
        type: 'COPY',
        text: i.label,
        id: i.value,
      }));

      // Mesmo formato usado em /api/send-group-message (type: 'button' + choices, sem imagem)
      const payloads: Array<{ name: string; payload: Record<string, unknown> }> = [
        {
          name: 'uazapi_type_button_choices',
          payload: { number, type: 'button', text: finalMessage, choices },
        },
        {
          name: 'uazapi_type_button_choices_and_buttons',
          payload: { number, type: 'button', text: finalMessage, choices, buttons },
        },
        {
          name: 'uazapi_type_button_buttons',
          payload: { number, type: 'button', text: finalMessage, buttons },
        },
      ];

      for (const { name, payload } of payloads) {
        const res = await postUazapi(`${baseUrl}/send/menu`, token, payload);
        attempts.push({ format: name, status: res.status, body: res.text.slice(0, 300) });

        if (res.ok) {
          console.log(`[send-delivery] ✅ Enviado com botões (${name}) para ${number}`);
          return NextResponse.json({
            success: true,
            withButtons: true,
            format: name,
            buttonsCount: items.length,
            attempts,
          });
        }
        console.warn(`[send-delivery] ${name} falhou (${res.status}): ${res.text.slice(0, 200)}`);
      }
    }

    // Fallback para texto simples
    const textRes = await postUazapi(`${baseUrl}/send/text`, token, {
      number,
      text: finalMessage,
    });
    attempts.push({ format: 'text_fallback', status: textRes.status, body: textRes.text.slice(0, 300) });

    if (!textRes.ok) {
      return NextResponse.json(
        { success: false, error: `UAZAPI retornou ${textRes.status}`, attempts },
        { status: textRes.status }
      );
    }

    return NextResponse.json({
      success: true,
      withButtons: false,
      buttonsCount: 0,
      attempts,
    });
  } catch (err: any) {
    console.error('[send-delivery] Erro interno:', err?.message || err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Erro interno' },
      { status: 500 }
    );
  }
}
