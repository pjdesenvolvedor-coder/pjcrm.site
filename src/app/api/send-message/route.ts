import { NextResponse } from 'next/server';

function formatPhoneWith55(phone: string): string {
  if (!phone) return '';
  let digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  // If digits doesn't start with 55 and length is 10 or 11 (Brazilian DDD + number), prepend 55
  if (!digits.startsWith('55') && (digits.length === 10 || digits.length === 11)) {
    digits = '55' + digits;
  }
  return digits;
}

interface CopyButtonInput {
  label?: string;
  value?: string;
}

async function postUazapi(url: string, token: string, payload: Record<string, any>) {
  return fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'token': token,
      'apikey': token,
    },
    body: JSON.stringify(payload),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { message, phoneNumber, token, copyButtons } = body;

    if (!message || !phoneNumber || !token) {
      return NextResponse.json({ error: 'Message, phoneNumber, and token are required' }, { status: 400 });
    }

    const formattedPhoneNumber = formatPhoneWith55(phoneNumber);
    const validButtons = Array.isArray(copyButtons)
      ? (copyButtons as CopyButtonInput[])
          .map((b) => ({
            label: (b?.label || '').trim(),
            value: (b?.value || '').trim(),
          }))
          .filter((b) => b.label.length > 0 && b.value.length > 0)
      : [];

    const textUrl = 'https://travelflow.uazapi.com/send/text';
    const menuUrl = 'https://travelflow.uazapi.com/send/menu';

    let actualTokenUsed = token;
    let endpointUsed = textUrl;
    let apiResponse: Response | null = null;

    if (validButtons.length > 0) {
      endpointUsed = menuUrl;
      // Formato exato validado pela UAZAPI: choices como "Label|copy:valor" + buttons com type COPY
      const menuPayload: Record<string, any> = {
        number: formattedPhoneNumber,
        type: 'button',
        text: message,
        choices: validButtons.map((b) => `${b.label}|copy:${b.value}`),
        buttons: validButtons.map((b) => ({
          type: 'COPY',
          text: b.label,
          id: b.value,
        })),
      };

      console.log(`[send-message] Tentando /send/menu com ${validButtons.length} botão(ões) para ${formattedPhoneNumber}`);
      apiResponse = await postUazapi(menuUrl, token, menuPayload);

      if (apiResponse.ok) {
        console.log(`[send-message] /send/menu OK (${apiResponse.status})`);
      } else {
        const menuErrText = await apiResponse.text().catch(() => '');
        console.warn(`[send-message] /send/menu falhou (${apiResponse.status}): ${menuErrText}`);

        // Tenta fallbackToken antes de desistir dos botões
        if ((apiResponse.status === 401 || apiResponse.status === 403) && body.fallbackToken && body.fallbackToken !== token) {
          console.log(`[send-message] Tentando fallbackToken no /send/menu...`);
          actualTokenUsed = body.fallbackToken;
          apiResponse = await postUazapi(menuUrl, body.fallbackToken, menuPayload);
          if (apiResponse.ok) {
            console.log(`[send-message] /send/menu OK com fallbackToken`);
          }
        }

        if (!apiResponse.ok) {
          const menuErrText2 = await apiResponse.text().catch(() => '');
          console.warn(`[send-message] /send/menu definitivamente falhou (${apiResponse.status}): ${menuErrText2}. Fallback para /send/text.`);
          apiResponse = null;
          actualTokenUsed = token;
        }
      }
    }

    if (!apiResponse) {
      endpointUsed = textUrl;
      actualTokenUsed = token;
      const textPayload = {
        number: formattedPhoneNumber,
        text: message,
      };
      apiResponse = await postUazapi(textUrl, token, textPayload);

      // Se o token principal falhar com 401 (Inválido) ou 403 e tiver fallbackToken, tenta o fallback
      if (!apiResponse.ok && (apiResponse.status === 401 || apiResponse.status === 403) && body.fallbackToken && body.fallbackToken !== token) {
        console.log(`[send-message] Token principal retornou ${apiResponse.status}. Tentando fallbackToken...`);
        actualTokenUsed = body.fallbackToken;
        apiResponse = await postUazapi(textUrl, body.fallbackToken, textPayload);
      }
    }

    const apiUrl = endpointUsed;

    let responseData: any;
    const responseText = await apiResponse.text();
    try {
      responseData = JSON.parse(responseText);
    } catch {
      responseData = { message: responseText };
    }

    if (!apiResponse.ok) {
      console.error(`UAZAPI failed with status ${apiResponse.status}: ${responseText}`);
      return NextResponse.json(
        { 
          success: false,
          error: responseData?.message || responseData?.error || 'Falha ao enviar mensagem via UAZAPI.', 
          details: responseData,
          httpStatus: apiResponse.status,
          formattedPhoneNumber,
          endpoint: apiUrl,
          timestamp: new Date().toISOString(),
        },
        { status: apiResponse.status }
      );
    }

    return NextResponse.json({ 
      success: true, 
      httpStatus: apiResponse.status,
      formattedPhoneNumber,
      endpoint: apiUrl,
      tokenUsed: `${actualTokenUsed.slice(0, 8)}••••••••${actualTokenUsed.slice(-4)}`,
      rawTokenUsed: actualTokenUsed,
      data: responseData,
      rawResponse: responseData,
      timestamp: new Date().toISOString(),
    });

  } catch (error: any) {
    console.error('API route /api/send-message error:', error);
    return NextResponse.json({ 
      success: false,
      error: 'Internal Server Error', 
      details: error?.message || String(error),
      httpStatus: 500,
      timestamp: new Date().toISOString(),
    }, { status: 500 });
  }
}

