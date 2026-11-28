
// deploy: 2026-04-14
'use client';

import { useState, useMemo, type ReactNode, useEffect, useRef } from 'react';
import { PlusCircle, MoreHorizontal, ArrowUpDown, CalendarIcon, MessageSquare, Trash2, User, Phone, Mail, CheckCircle2, ShoppingCart, CalendarDays, Banknote, Wallet, FilePenLine, RefreshCw, X, Eye, LifeBuoy, Plus, ArrowUp, ArrowDown, Search, Key, Monitor, Clock, RotateCw, Send, Link2, ShieldEllipsis, Download, Upload, Webhook, Loader2, ChevronDown, Check } from 'lucide-react';
import { add, format } from 'date-fns';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { collection, Timestamp, doc, query, orderBy, serverTimestamp, addDoc } from 'firebase/firestore';
import { buildDeliveryCopyButtons } from '@/lib/delivery-buttons';

import { PageHeader } from '@/components/page-header';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { useFirebase, useUser, setDocumentNonBlocking, deleteDocumentNonBlocking, useDoc, addDocumentNonBlocking, useCollection, useMemoFirebase } from '@/firebase';
import type { Client, Settings, Subscription } from '@/lib/types';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import Image from 'next/image';
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';

const clientTypes = ["PACOTE", "REVENDA"] as const;
const paymentMethods = ["PIX", "Cartão", "Boleto"] as const;
const screenOptions = ["1", "2", "3", "4", "5", "6", "7"] as const;
const deliveryMethods = ["credentials", "link"] as const;

// Helper to format CPF or Email
const formatEmailOrCPF = (value: string) => {
    // Trim leading/trailing whitespace immediately
    const trimmed = value.trim();
    
    // Se o valor contém letras ou o símbolo @, ignoramos a formatação de CPF
    // Isso permite e-mails com números (ex: joao123@gmail.com)
    if (/[a-zA-Z@]/.test(trimmed)) {
        return trimmed;
    }

    const cleanValue = trimmed.replace(/\D/g, '');
    
    // Só aplica máscara se o que sobrar forem apenas números e não tiver cara de e-mail
    if (cleanValue.length > 0) {
        let formatted = cleanValue;
        if (cleanValue.length > 3) formatted = `${cleanValue.slice(0, 3)}.${cleanValue.slice(3)}`;
        if (cleanValue.length > 6) formatted = `${cleanValue.slice(0, 3)}.${cleanValue.slice(3, 6)}.${cleanValue.slice(6)}`;
        if (cleanValue.length > 9) formatted = `${cleanValue.slice(0, 3)}.${cleanValue.slice(3, 6)}.${cleanValue.slice(6, 9)}-${cleanValue.slice(9, 11)}`;
        return formatted.slice(0, 14);
    }
    
    return trimmed;
};

// Helper to resolve custom delivery message templates with partial case-insensitive matching
function getCustomDeliveryMessage(
  customMessages: Record<string, string> | undefined,
  subscriptionName: string | undefined,
  defaultMessage: string | undefined
): string | undefined {
  if (!customMessages || !subscriptionName) return defaultMessage;
  const subNameLower = subscriptionName.trim().toLowerCase();
  
  // 1. Exact match (case-insensitive)
  for (const [key, msg] of Object.entries(customMessages)) {
    if (key.trim().toLowerCase() === subNameLower) {
      return msg;
    }
  }
  
  // 2. Partial match (longest key matching wins)
  let bestMatchKey = '';
  let bestMatchMsg: string | undefined = undefined;
  
  for (const [key, msg] of Object.entries(customMessages)) {
    const keyLower = key.trim().toLowerCase();
    if (keyLower && (subNameLower.includes(keyLower) || keyLower.includes(subNameLower))) {
      if (keyLower.length > bestMatchKey.length) {
        bestMatchKey = keyLower;
        bestMatchMsg = msg;
      }
    }
  }
  
  return bestMatchMsg !== undefined ? bestMatchMsg : defaultMessage;
}

export function parseSafeDate(rawDate: any): Date | null {
  if (!rawDate) return null;
  if (typeof rawDate?.toDate === 'function') {
    try {
      const d = rawDate.toDate();
      return isNaN(d.getTime()) ? null : d;
    } catch {
      return null;
    }
  }
  if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
    return rawDate;
  }
  if (typeof rawDate === 'number') {
    const d = new Date(rawDate);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof rawDate === 'object' && typeof rawDate.seconds === 'number') {
    const d = new Date(rawDate.seconds * 1000 + (rawDate.nanoseconds || 0) / 1000000);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof rawDate === 'object' && typeof rawDate._seconds === 'number') {
    const d = new Date(rawDate._seconds * 1000 + (rawDate._nanoseconds || 0) / 1000000);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof rawDate === 'string') {
    const trimmed = rawDate.trim();
    if (!trimmed) return null;
    const brMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (brMatch) {
      const day = parseInt(brMatch[1], 10);
      const month = parseInt(brMatch[2], 10) - 1;
      let year = parseInt(brMatch[3], 10);
      if (year < 100) year += 2000;
      const d = new Date(year, month, day);
      return isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function safeFormatDate(rawDate: any, formatStr = 'dd/MM/yyyy', fallback = '-'): string {
  const parsed = parseSafeDate(rawDate);
  if (!parsed) return fallback;
  try {
    return format(parsed, formatStr);
  } catch {
    return fallback;
  }
}

const clientSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  telegramUser: z.string().optional(),
  phone: z.string().min(1, 'Número é obrigatório'),
  clientType: z.enum(clientTypes).optional(),
  deliveryMethod: z.enum(deliveryMethods).default("credentials"),
  emails: z.array(z.object({ value: z.string().optional() })).optional(),
  password: z.string().optional(),
  screen: z.string().optional(),
  pinScreen: z.string().optional(),
  accessLink: z.string().optional(),
  dueDate: z.string().optional(),
  dueTimeHour: z.string().optional(),
  dueTimeMinute: z.string().optional(),
  notes: z.string().optional(),
  quantity: z.string().optional(),
  subscription: z.string().min(1, 'Assinatura é obrigatória'),
  paymentMethod: z.enum(paymentMethods).optional(),
  amountPaid: z.string().optional(),
}).superRefine((data, ctx) => {
    if (data.deliveryMethod === 'credentials') {
        if (!data.clientType && (!data.password || data.password.trim() === '')) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Senha é obrigatória para entrega de dados.",
                path: ["password"],
            });
        }

        if (!data.emails || data.emails.length === 0 || !data.emails[0].value) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "Pelo menos um e-mail ou CPF é obrigatório para entrega de dados.",
                path: ["emails"],
            });
        }
    }

    if (data.emails) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const cpfRegex = /^\d{3}\.\d{3}\.\d{3}-\d{2}$/;
        
        data.emails.forEach((e, idx) => {
            if (e.value) {
                const trimmedValue = e.value.trim();
                const isEmail = emailRegex.test(trimmedValue);
                const isCpf = cpfRegex.test(trimmedValue);
                
                if (!isEmail && !isCpf) {
                    ctx.addIssue({
                        code: z.ZodIssueCode.custom,
                        message: "Insira um e-mail válido ou CPF (000.000.000-00)",
                        path: ["emails", idx, "value"],
                    });
                }
            }
        });
    }
});

function SendMessageDialog({ client, onSend, onCancel, isSending }: { client: Client; onSend: (message: string) => void; onCancel: () => void; isSending: boolean; }) {
  const [message, setMessage] = useState('');
  return (
    <div className="space-y-4">
      <DialogHeader>
          <DialogTitle>Enviar Mensagem para {client.name}</DialogTitle>
          <DialogDescription>
              Digite a mensagem que você deseja enviar para o número {client.phone}.
          </DialogDescription>
      </DialogHeader>
      <div className="py-2 space-y-2">
        <Label htmlFor="message">Sua Mensagem</Label>
        <Textarea 
            id="message" 
            placeholder="Olá {cliente}, como posso ajudar?..." 
            value={message} 
            onChange={(e) => setMessage(e.target.value)} 
            className="min-h-[120px]" 
        />
        <p className="text-[10px] text-muted-foreground">Nota: Tags manuais como {"{cliente}"} não funcionam neste envio direto.</p>
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={onCancel} disabled={isSending}>Cancelar</Button>
        <Button onClick={() => onSend(message)} disabled={!message.trim() || isSending}>
            {isSending ? <><RefreshCw className="mr-2 h-4 w-4 animate-spin" />Enviando...</> : <><Send className="mr-2 h-4 w-4" />Enviar Agora</>}
        </Button>
      </DialogFooter>
    </div>
  );
}

function ClientForm({ initialData, onFinished }: { initialData?: Partial<Client>, onFinished: () => void }) {
  const { firestore, effectiveUserId, userProfile } = useFirebase();
  const { user } = useUser();
  const { toast } = useToast();
  const isEditing = !!initialData?.id;

  const subscriptionsQuery = useMemoFirebase(() => {
    if (!effectiveUserId) return null;
    return query(collection(firestore, 'users', effectiveUserId, 'subscriptions'), orderBy('name'));
  }, [firestore, effectiveUserId]);
  const { data: subscriptions } = useCollection<Subscription>(subscriptionsQuery);

  const settingsDocRef = useMemoFirebase(() => {
    if (!effectiveUserId) return null;
    return doc(firestore, 'users', effectiveUserId, 'settings', 'config');
  }, [firestore, effectiveUserId]);
  const { data: settings } = useDoc<Settings>(settingsDocRef);


  const defaultEmails = useMemo(() => {
    if (initialData?.email) {
      return Array.isArray(initialData.email) ? initialData.email.map(e => ({ value: e })) : [{ value: initialData.email }];
    }
    return [{ value: '' }];
  }, [initialData]);

  const form = useForm<z.infer<typeof clientSchema>>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      name: initialData?.name || '',
      telegramUser: initialData?.telegramUser || '',
      phone: initialData?.phone || '',
      clientType: initialData?.clientType || undefined,
      deliveryMethod: initialData?.deliveryMethod || "credentials",
      emails: defaultEmails,
      password: initialData?.password || '',
      screen: initialData?.screen || '',
      pinScreen: initialData?.pinScreen || '',
      accessLink: initialData?.accessLink || '',
      dueDate: safeFormatDate(initialData?.dueDate, 'dd/MM/yy', ''),
      dueTimeHour: safeFormatDate(initialData?.dueDate, 'HH', ''),
      dueTimeMinute: safeFormatDate(initialData?.dueDate, 'mm', ''),
      notes: initialData?.notes || '',
      quantity: defaultEmails.length.toString(),
      subscription: initialData?.subscription || '',
      paymentMethod: (initialData?.paymentMethod as any) || 'PIX',
      amountPaid: initialData?.amountPaid || ''
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'emails' });
  const clientType = form.watch('clientType');
  const deliveryMethod = form.watch('deliveryMethod');
  const [activeTab, setActiveTab] = useState('dados');
  const { isSubmitting } = form.formState;
  const [productSearch, setProductSearch] = useState('');
  const [isSelectOpen, setIsSelectOpen] = useState(false);
  const lastKeyTimeRef = useRef<number>(0);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (!isSelectOpen) return;
      
      // Ignore if user is typing inside any input or textarea
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }

      if (e.altKey || e.ctrlKey || e.metaKey) return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        setProductSearch(prev => prev.slice(0, -1));
        return;
      }

      if (e.key === 'Escape') {
        setIsSelectOpen(false);
        return;
      }

      const filtered = subscriptions?.filter(s =>
        s.name.toLowerCase().startsWith(productSearch.toLowerCase())
      ) || [];

      if (e.key === 'Enter') {
        e.preventDefault();
        if (filtered.length > 0) {
          const first = filtered[0];
          form.setValue('subscription', first.name);
          const sub = subscriptions?.find(x => x.name === first.name);
          if (sub) form.setValue('amountPaid', sub.value);
          setIsSelectOpen(false);
        }
        return;
      }

      // Capture alphanumeric keys and space
      if (e.key.length === 1 && /^[a-zA-Z0-9\s]$/.test(e.key)) {
        e.preventDefault();
        const now = Date.now();
        const timeDiff = now - lastKeyTimeRef.current;
        lastKeyTimeRef.current = now;

        setProductSearch(prev => {
          return timeDiff > 1500 ? e.key : prev + e.key;
        });
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [isSelectOpen, productSearch, subscriptions, form]);

  useEffect(() => {
    if (!isEditing && settings !== undefined) {
      if (settings?.usePresetTime && settings.presetHour && settings.presetMinute) {
          form.setValue('dueTimeHour', settings.presetHour);
          form.setValue('dueTimeMinute', settings.presetMinute);
      } else {
          const now = new Date();
          form.setValue('dueTimeHour', now.getHours().toString().padStart(2, '0'));
          form.setValue('dueTimeMinute', now.getMinutes().toString().padStart(2, '0'));
      }
    }
  }, [isEditing, settings, form]);
  
  useEffect(() => {
    form.setValue('quantity', fields.length.toString());
  }, [fields, form]);

  const handleDateInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 6) value = value.slice(0, 6);
    let formatted = value;
    if (value.length > 2) formatted = `${value.slice(0, 2)}/${value.slice(2)}`;
    if (value.length > 4) formatted = `${value.slice(0, 2)}/${value.slice(2, 4)}/${value.slice(4)}`;
    form.setValue('dueDate', formatted);
  };

  const onSubmit = async (values: z.infer<typeof clientSchema>) => {
    if (!effectiveUserId || !user) return;
    
    // Trim all strings in values safely and sanitize phone number to digits only (e.g. 93 8400-7250 -> 9384007250)
    const trimmedName = values.name.trim();
    const trimmedPhone = values.phone.replace(/\D/g, '');
    const trimmedPassword = values.password ? values.password.trim() : '';
    const trimmedScreen = values.screen ? values.screen.trim() : '';
    const trimmedPinScreen = values.pinScreen ? values.pinScreen.trim() : '';
    const trimmedAccessLink = values.accessLink ? values.accessLink.trim() : '';
    const trimmedDueDate = values.dueDate ? values.dueDate.trim() : '';
    const trimmedNotes = values.notes ? values.notes.trim() : '';
    const trimmedSubscription = values.subscription.trim();
    const trimmedAmountPaid = values.amountPaid ? values.amountPaid.trim() : '';
    const trimmedTelegramUser = values.telegramUser ? values.telegramUser.trim() : '';

    let dueDateTimestamp: Timestamp | undefined = undefined;
    if (trimmedDueDate && trimmedDueDate.length === 8) {
        const [day, month, year] = trimmedDueDate.split('/');
        const date = new Date(parseInt(year, 10) + 2000, parseInt(month, 10) - 1, parseInt(day, 10));
        if (!isNaN(date.getTime())) {
            date.setHours(parseInt(values.dueTimeHour || '0', 10), parseInt(values.dueTimeMinute || '0', 10));
            dueDateTimestamp = Timestamp.fromDate(date);
        }
    }

    const emailList = values.emails 
        ? values.emails.map(email => email.value ? email.value.trim() : '').filter(Boolean) as string[]
        : [];

    const clientData: any = {
      userId: effectiveUserId,
      name: trimmedName,
      email: emailList,
      phone: trimmedPhone,
      password: (values.deliveryMethod === 'credentials' && !values.clientType) ? (trimmedPassword || null) : null,
      screen: (values.deliveryMethod === 'credentials' && !values.clientType) ? (trimmedScreen || null) : null,
      pinScreen: (values.deliveryMethod === 'credentials' && !values.clientType) ? (trimmedPinScreen || null) : null,
      accessLink: values.deliveryMethod === 'link' ? (trimmedAccessLink || null) : null,
      deliveryMethod: values.deliveryMethod,
      telegramUser: trimmedTelegramUser || null,
      clientType: values.clientType ?? null,
      dueDate: dueDateTimestamp ?? null,
      notes: trimmedNotes || null,
      quantity: emailList.length || 1,
      subscription: trimmedSubscription,
      paymentMethod: values.paymentMethod ?? null,
      amountPaid: trimmedAmountPaid || null,
      agentId: user.uid,
      agentName: userProfile ? `${userProfile.firstName} ${userProfile.lastName}` : 'Sistema',
    };

    if (isEditing && initialData?.id) {
        const docRef = doc(firestore, 'users', effectiveUserId, 'clients', initialData.id);
        let newStatus = (initialData as Client)?.status || 'Ativo';
        if (newStatus !== 'Inativo') {
            newStatus = (dueDateTimestamp && dueDateTimestamp.toDate() > new Date()) ? 'Ativo' : (dueDateTimestamp ? 'Vencido' : 'Ativo');
        }
        setDocumentNonBlocking(docRef, { ...clientData, status: newStatus, needsSupport: (initialData as Client)?.needsSupport || false }, { merge: true });
        toast({ title: "Cliente atualizado!" });
    } else {
        const newStatus = (dueDateTimestamp && dueDateTimestamp.toDate() <= new Date()) ? 'Vencido' : 'Ativo';
        await addDoc(collection(firestore, 'users', effectiveUserId, 'clients'), { 
            ...clientData, status: newStatus, needsSupport: false, createdAt: serverTimestamp(), upsellSent: false
        });
        toast({ title: "Cliente adicionado!" });
        onFinished();

        // Executa a sequência em segundo plano de forma assíncrona
        (async () => {
            const token = settings?.webhookToken;
            const deliveryMethod = values.deliveryMethod || 'credentials';

            // 1. PRIMEIRO: Envia a mensagem de entrega de credenciais/acesso IMEDIATAMENTE ao WhatsApp
            const isDeliveryActive = deliveryMethod === 'link'
                ? (settings?.isDeliveryLinkAutomationActive !== false)
                : (settings?.isDeliveryAutomationActive !== false);

            const customTemplate = deliveryMethod === 'link'
                ? getCustomDeliveryMessage(settings?.customDeliveryLinkMessages, trimmedSubscription, settings?.deliveryLinkMessage)
                : getCustomDeliveryMessage(settings?.customDeliveryMessages, trimmedSubscription, settings?.deliveryMessage);

            const defaultTemplate = deliveryMethod === 'link'
                ? "Olá {cliente}! Segue o link de acesso da sua assinatura:\n\n📦 Assinatura: {assinatura}\n🔗 Link: {link}\n📅 Vencimento: {vencimento}"
                : "Olá {cliente}! Seguem os dados de acesso da sua assinatura:\n\n📦 Assinatura: {assinatura}\n📧 Email: {email}\n🔑 Senha: {senha}\n📺 Tela: {tela}\n🔢 Pin: {pin_tela}\n📅 Vencimento: {vencimento}";

            const deliveryMessageTemplate = customTemplate || defaultTemplate;

            if (isDeliveryActive && deliveryMessageTemplate && token) {
                // Não aplica "N/A" na senha — passa o valor real para a API montar os botões corretamente
                const rawEmail = emailList.join(', ');
                const rawPassword = (deliveryMethod === 'credentials' && !values.clientType) ? trimmedPassword : '';

                let formattedMessage = deliveryMessageTemplate
                    .replace(/{cliente}/g, trimmedName)
                    .replace(/{telefone}/g, trimmedPhone)
                    .replace(/{email}/g, rawEmail || 'N/A')
                    .replace(/{senha}/g, rawPassword || 'ACESSO VIA CODIGO')
                    .replace(/{tela}/g, trimmedScreen || 'N/A')
                    .replace(/{pin_tela}/g, trimmedPinScreen || 'N/A')
                    .replace(/{link}/g, trimmedAccessLink || 'N/A')
                    .replace(/{assinatura}/g, trimmedSubscription)
                    .replace(/{vencimento}/g, dueDateTimestamp ? format(dueDateTimestamp.toDate(), 'dd/MM/yyyy') : 'N/A')
                    .replace(/{valor}/g, trimmedAmountPaid || '0,00')
                    .replace(/{status}/g, newStatus);

                try {
                    const deliveryRes = await fetch('/api/send-delivery', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            message: formattedMessage,
                            phoneNumber: trimmedPhone,
                            token,
                            email: rawEmail,
                            password: rawPassword,
                        }),
                    });
                    const deliveryData = await deliveryRes.json().catch(() => ({}));
                    console.log('[send-delivery] resposta:', deliveryData);
                } catch (err) {
                    console.error('Erro ao enviar mensagem de entrega:', err);
                }
            }

            // 2. SEGUNDO: Adiciona o Contato diretamente na agenda do WhatsApp via API
            if (token) {
                fetch('/api/contact/add', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: trimmedName,
                        number: trimmedPhone,
                        token: token
                    })
                }).catch((e) => console.error("Falha ao adicionar contato na agenda:", e));
            }

            // 3. TERCEIRO: Aguarda 3 segundos antes de disparar o Cron/Upsell para garantir que as credenciais cheguem PRIMEIRO!
            await new Promise(r => setTimeout(r, 3000));
            fetch('/api/cron/run').catch(() => {});
        })();
        return;
    }
    onFinished();
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <div className="max-h-[60vh] overflow-y-auto pr-2 py-1">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="dados">Dados</TabsTrigger>
            <TabsTrigger value="vencimento">Vencimento</TabsTrigger>
            <TabsTrigger value="pagamento">Pagamento</TabsTrigger>
          </TabsList>
          <TabsContent value="dados" className="py-6 space-y-4">
                <FormField
                    control={form.control}
                    name="clientType"
                    render={({ field }) => (
                        <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4">
                            <FormLabel className="md:text-right">Tipo</FormLabel>
                            <div className="md:col-span-3 flex gap-2">
                                <Button 
                                    type="button" 
                                    variant={!field.value ? "default" : "outline"} 
                                    size="sm" 
                                    className="flex-1 md:flex-none"
                                    onClick={() => {
                                        field.onChange(undefined);
                                        form.setValue('emails', [{ value: '' }]);
                                    }}
                                >
                                    Individual
                                </Button>
                                <Button 
                                    type="button" 
                                    variant={field.value === "PACOTE" ? "default" : "outline"} 
                                    size="sm" 
                                    className="flex-1 md:flex-none"
                                    onClick={() => field.onChange("PACOTE")}
                                >
                                    Pacote / Revenda
                                </Button>
                            </div>
                        </FormItem>
                    )}
                />
                
                <FormField
                    control={form.control}
                    name="deliveryMethod"
                    render={({ field }) => (
                        <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4 border-y py-2 border-dashed">
                            <FormLabel className="md:text-right font-bold text-xs uppercase">Entrega por</FormLabel>
                            <div className="md:col-span-3 flex gap-2">
                                <Button 
                                    type="button" 
                                    variant={field.value === 'credentials' ? "default" : "outline"} 
                                    size="sm" 
                                    className="flex-1 h-8 text-xs gap-1"
                                    onClick={() => field.onChange("credentials")}
                                >
                                    <Key className="h-3 w-3" /> Email / Senha
                                </Button>
                                <Button 
                                    type="button" 
                                    variant={field.value === 'link' ? "default" : "outline"} 
                                    size="sm" 
                                    className="flex-1 h-8 text-xs gap-1"
                                    onClick={() => field.onChange("link")}
                                >
                                    <Link2 className="h-3 w-3" /> Link de Acesso
                                </Button>
                            </div>
                        </FormItem>
                    )}
                />

                <FormField control={form.control} name="name" render={({ field }) => ( <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4"><FormLabel className="md:text-right">Nome *</FormLabel><FormControl><Input placeholder="Nome" {...field} className="md:col-span-3" /></FormControl><FormMessage className="md:col-start-2 md:col-span-3" /></FormItem>)} />
                <FormField control={form.control} name="phone" render={({ field }) => ( <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4"><FormLabel className="md:text-right">Número *</FormLabel><FormControl><Input placeholder="WhatsApp" {...field} className="md:col-span-3" /></FormControl><FormMessage className="md:col-start-2 md:col-span-3" /></FormItem>)} />
                
                <div className="grid grid-cols-1 md:grid-cols-4 md:items-start gap-4">
                    <FormLabel className="md:text-right md:pt-2">
                        Emails/CPF {deliveryMethod === 'credentials' && '*'}
                    </FormLabel>
                    <div className="md:col-span-3 space-y-2">
                        {!clientType ? (
                            <FormField control={form.control} name="emails.0.value" render={({ field }) => ( 
                                <FormItem>
                                    <FormControl>
                                        <Input 
                                            placeholder="email@exemplo.com ou CPF" 
                                            {...field} 
                                            onChange={(e) => field.onChange(formatEmailOrCPF(e.target.value))}
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem> 
                            )} />
                        ) : (
                            <>
                                <ScrollArea className="h-40 w-full rounded-md border p-4 space-y-2">
                                    {fields.map((item, index) => (
                                        <FormField key={item.id} control={form.control} name={`emails.${index}.value`} render={({ field }) => (
                                            <FormItem>
                                                <div className="flex items-center gap-2">
                                                    <FormControl>
                                                        <Input 
                                                            placeholder="email ou CPF" 
                                                            {...field} 
                                                            onChange={(e) => field.onChange(formatEmailOrCPF(e.target.value))}
                                                        />
                                                    </FormControl>
                                                    {fields.length > 1 && <Button type="button" variant="ghost" size="icon" onClick={() => remove(index)}><X className="h-4 w-4" /></Button>}
                                                </div>
                                                <FormMessage />
                                            </FormItem>
                                        )}/>
                                    ))}
                                </ScrollArea>
                                <Button type="button" variant="outline" size="sm" onClick={() => append({ value: '' })}><Plus className="mr-2 h-4 w-4" />Adicionar Item</Button>
                            </>
                        )}
                    </div>
                </div>

                {deliveryMethod === 'credentials' && !clientType && (
                  <>
                    <FormField control={form.control} name="password" render={({ field }) => (
                        <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4"><FormLabel className="md:text-right">Senha *</FormLabel><FormControl><div className="relative md:col-span-3"><Key className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Senha" {...field} className="pl-9" /></div></FormControl><FormMessage className="md:col-start-2 md:col-span-3" /></FormItem>
                    )}/>
                    <FormField control={form.control} name="screen" render={({ field }) => (
                        <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4">
                          <FormLabel className="md:text-right">Tela</FormLabel>
                          <Select onValueChange={field.onChange} defaultValue={field.value}>
                            <FormControl>
                              <SelectTrigger className="md:col-span-3">
                                <div className="flex items-center gap-2">
                                  <Monitor className="h-4 w-4 text-muted-foreground" />
                                  <SelectValue placeholder="Tela" />
                                </div>
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {screenOptions.map(o => <SelectItem key={o} value={o}>Tela {o}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </FormItem>
                    )}/>
                    <FormField control={form.control} name="pinScreen" render={({ field }) => (
                        <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4">
                            <FormLabel className="md:text-right">PIN Tela</FormLabel>
                            <FormControl>
                                <div className="relative md:col-span-3">
                                    <ShieldEllipsis className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                    <Input placeholder="PIN (Opcional)" {...field} className="pl-9" />
                                </div>
                            </FormControl>
                            <FormMessage className="md:col-start-2 md:col-span-3" />
                        </FormItem>
                    )}/>
                  </>
                )}

                {deliveryMethod === 'link' && (
                    <FormField control={form.control} name="accessLink" render={({ field }) => (
                        <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4">
                            <FormLabel className="md:text-right">Link de Acesso</FormLabel>
                            <FormControl>
                                <div className="relative md:col-span-3">
                                    <Link2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                    <Input placeholder="https://..." {...field} className="pl-9" />
                                </div>
                            </FormControl>
                            <FormMessage className="md:col-start-2 md:col-span-3" />
                        </FormItem>
                    )}/>
                )}
          </TabsContent>
          <TabsContent value="vencimento" className="py-6 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4"><Label className="md:text-right">Definir</Label><div className="md:col-span-3 flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={() => { const now = new Date(); form.setValue('dueDate', format(now, 'dd/MM/yy')); form.setValue('dueTimeHour', format(now, 'HH')); form.setValue('dueTimeMinute', format(now, 'mm')); }}>Hoje</Button><Button type="button" variant="outline" size="sm" onClick={() => form.setValue('dueDate', format(add(new Date(), { days: 15 }), 'dd/MM/yy'))}>15 dias</Button><Button type="button" variant="outline" size="sm" onClick={() => form.setValue('dueDate', format(add(add(new Date(), { months: 1 }), { days: -1 }), 'dd/MM/yy'))}>29 dias</Button><Button type="button" variant="outline" size="sm" onClick={() => form.setValue('dueDate', format(add(new Date(), { months: 1 }), 'dd/MM/yy'))}>1 mês</Button></div></div>
                <FormField control={form.control} name="dueDate" render={({ field }) => ( <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4"><FormLabel className="md:text-right">Data</FormLabel><div className='md:col-span-3'><div className="relative"><button type="button" onClick={() => { const now = new Date(); form.setValue('dueDate', format(now, 'dd/MM/yy')); }} className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all cursor-pointer z-10" title="Definir para hoje"><CalendarIcon className="h-4 w-4" /></button><FormControl><Input placeholder="dd/mm/aa" {...field} onChange={handleDateInputChange} className="pl-9" /></FormControl></div></div></FormItem> )} />
                
                <div className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4">
                    <FormLabel className="md:text-right">Horário</FormLabel>
                    <div className="md:col-span-3 flex items-center gap-2">
                        <div className="relative flex-1">
                            <button
                                type="button"
                                onClick={() => {
                                    const now = new Date();
                                    form.setValue('dueTimeHour', format(now, 'HH'));
                                    form.setValue('dueTimeMinute', format(now, 'mm'));
                                }}
                                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all cursor-pointer z-10"
                                title="Definir horário atual"
                            >
                                <Clock className="h-4 w-4" />
                            </button>
                            <FormField
                                control={form.control}
                                name="dueTimeHour"
                                render={({ field }) => (
                                    <FormControl>
                                        <Input {...field} placeholder="HH" className="pl-9 text-center" maxLength={2} />
                                    </FormControl>
                                )}
                            />
                        </div>
                        <span className="font-bold text-lg">:</span>
                        <div className="relative flex-1">
                            <FormField
                                control={form.control}
                                name="dueTimeMinute"
                                render={({ field }) => (
                                    <FormControl>
                                        <Input {...field} placeholder="MM" className="text-center" maxLength={2} />
                                    </FormControl>
                                )}
                            />
                        </div>
                    </div>
                </div>

                <FormField control={form.control} name="notes" render={({ field }) => ( <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-start gap-4"><FormLabel className="md:text-right md:pt-2">Notas</FormLabel><FormControl><Textarea placeholder="Obs..." className="md:col-span-3" {...field} /></FormControl></FormItem> )} />
          </TabsContent>
          <TabsContent value="pagamento" className="py-6 space-y-4">
                <FormField control={form.control} name="subscription" render={({ field }) => (
                  <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4">
                    <FormLabel className="md:text-right">Plano *</FormLabel>
                    <Select 
                      onValueChange={(v) => { 
                        field.onChange(v); 
                        const s = subscriptions?.find(x => x.name === v); 
                        if (s) form.setValue('amountPaid', s.value); 
                      }} 
                      value={field.value}
                      open={isSelectOpen}
                      onOpenChange={(open) => {
                        setIsSelectOpen(open);
                        if (open) setProductSearch('');
                      }}
                    >
                      <FormControl>
                        <SelectTrigger className="md:col-span-3">
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {productSearch && (
                          <div className="bg-muted px-2 py-1 text-[10px] text-muted-foreground flex justify-between items-center border-b sticky top-0 z-10">
                            <span>Filtrando por: <strong className="text-foreground uppercase">{productSearch}</strong></span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setProductSearch('');
                              }}
                              className="hover:text-foreground font-semibold underline ml-2"
                            >
                              Limpar
                            </button>
                          </div>
                        )}
                        {(() => {
                          const filtered = subscriptions?.filter(s =>
                            s.name.toLowerCase().startsWith(productSearch.toLowerCase())
                          ) || [];

                          if (filtered.length === 0) {
                            return <div className="py-4 text-center text-xs text-muted-foreground">Nenhum plano iniciando com &ldquo;{productSearch}&rdquo;.</div>;
                          }

                          return filtered.map(s => (
                            <SelectItem key={s.id} value={s.name}>
                              {s.name}
                            </SelectItem>
                          ));
                        })()}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )} />
                <FormField control={form.control} name="paymentMethod" render={({ field }) => (
                  <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4">
                    <FormLabel className="md:text-right">Forma *</FormLabel>
                    <div className="md:col-span-3 flex flex-wrap gap-2">
                        {paymentMethods.map(m => (
                            <Button
                                key={m}
                                type="button"
                                variant={field.value === m ? "default" : "outline"}
                                size="sm"
                                className="flex-1 md:flex-none"
                                onClick={() => field.onChange(m)}
                            >
                                {m}
                            </Button>
                        ))}
                    </div>
                    <FormMessage className="md:col-start-2 md:col-span-3" />
                  </FormItem>
                )} />
                <FormField control={form.control} name="amountPaid" render={({ field }) => ( <FormItem className="grid grid-cols-1 md:grid-cols-4 md:items-center gap-4"><FormLabel className="md:text-right">Valor</FormLabel><div className="relative md:col-span-3"><span className="absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">R$</span><FormControl><Input {...field} placeholder="0,00" className="pl-9" /></FormControl></div></FormItem> )} />
          </TabsContent>
        </Tabs>
      </div>
      <DialogFooter className="pt-4 flex flex-col-reverse sm:flex-row sm:justify-between sm:items-center gap-2">
          <div className="flex gap-2 w-full sm:w-auto">
            {activeTab !== 'dados' && (
              <Button 
                variant="outline" 
                type="button" 
                className="flex-1 sm:flex-none"
                onClick={() => {
                  if (activeTab === 'pagamento') setActiveTab('vencimento');
                  else if (activeTab === 'vencimento') setActiveTab('dados');
                }}
              >
                Voltar
              </Button>
            )}
            <Button variant="ghost" type="button" className="flex-1 sm:flex-none" onClick={onFinished}>Cancelar</Button>
          </div>
          
          <div className="flex w-full sm:w-auto">
            {activeTab === 'dados' && (
              <Button 
                type="button" 
                className="w-full sm:w-auto"
                onClick={async () => {
                  const isValid = await form.trigger(['name', 'phone', 'emails', 'password', 'screen', 'pinScreen', 'accessLink']);
                  if (isValid) {
                    setActiveTab('vencimento');
                  }
                }}
              >
                Próximo
              </Button>
            )}
            
            {activeTab === 'vencimento' && (
              <Button 
                type="button" 
                className="w-full sm:w-auto"
                onClick={async () => {
                  const isValid = await form.trigger(['dueDate']);
                  if (isValid) {
                    setActiveTab('pagamento');
                  }
                }}
              >
                Avançar
              </Button>
            )}
            
            {activeTab === 'pagamento' && (
              <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
                {isSubmitting ? (
                  <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> {isEditing ? 'Salvando...' : 'Cadastrando...'}</>
                ) : (
                  isEditing ? 'Salvar' : 'Cadastrar'
                )}
              </Button>
            )}
          </div>
        </DialogFooter>
      </form>
    </Form>
  )
}

function RenewDialog({ client, onFinished }: { client: Client, onFinished: () => void }) {
    const { firestore, effectiveUserId, userProfile } = useFirebase();
    const { user } = useUser();
    const { toast } = useToast();
    const [emails, setEmails] = useState(Array.isArray(client.email) ? client.email.join(', ') : (client.email || ''));
    const [password, setPassword] = useState(client.password || '');
    const [subscription, setSubscription] = useState(client.subscription || '');
    const [amount, setAmount] = useState(client.amountPaid || '0,00');
    const [period, setPeriod] = useState('1');

    const subscriptionsQuery = useMemoFirebase(() => {
        if (!effectiveUserId) return null;
        return query(collection(firestore, 'users', effectiveUserId, 'subscriptions'), orderBy('name'));
    }, [firestore, effectiveUserId]);
    const { data: subscriptions } = useCollection<Subscription>(subscriptionsQuery);

    const handleRenewAction = () => {
        if (!effectiveUserId || !user) return;
        const clientDocRef = doc(firestore, 'users', effectiveUserId, 'clients', client.id);
        
        const monthsToAdd = parseInt(period, 10) || 1;
        const newDueDate = add(new Date(), { months: monthsToAdd });
        
        setDocumentNonBlocking(clientDocRef, {
            status: 'Ativo',
            email: emails.split(',').map(e => e.trim()).filter(Boolean),
            password: password.trim() || null,
            subscription: subscription.trim() || null,
            amountPaid: amount,
            dueDate: Timestamp.fromDate(newDueDate),
            firstCreatedAt: client.firstCreatedAt || client.createdAt || serverTimestamp(),
            renewalCount: (client.renewalCount || 0) + 1,
            sentUpsellIds: [],
            sentRemarketingIds: [],
            agentId: user.uid,
            agentName: userProfile ? `${userProfile.firstName} ${userProfile.lastName}` : 'Sistema',
        }, { merge: true });

        toast({ title: "Cliente Renovado!", description: `Acesso estendido para ${client.name}.` });
        onFinished();
    };

    return (
        <div className="space-y-6 pt-4">
            <div className="space-y-4">
                <div className="space-y-2">
                    <Label>Plano / Produto *</Label>
                    {subscriptions && subscriptions.length > 0 ? (
                        <Select 
                            value={subscription} 
                            onValueChange={(val) => {
                                setSubscription(val);
                                const selectedSub = subscriptions.find(s => s.name === val);
                                if (selectedSub) {
                                    setAmount(selectedSub.value);
                                }
                            }}
                        >
                            <SelectTrigger>
                                <SelectValue placeholder="Selecione o plano/produto" />
                            </SelectTrigger>
                            <SelectContent>
                                {subscriptions.map(sub => (
                                    <SelectItem key={sub.id} value={sub.name}>
                                        {sub.name}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    ) : (
                        <Input 
                            value={subscription} 
                            onChange={(e) => setSubscription(e.target.value)} 
                            placeholder="Nome do produto/plano" 
                        />
                    )}
                </div>

                <div className="space-y-2">
                    <Label>E-mails/CPF em uso (Separe por vírgula se houver mais de um)</Label>
                    <Input 
                        value={emails} 
                        onChange={(e) => setEmails(formatEmailOrCPF(e.target.value))} 
                        placeholder="email@exemplo.com ou CPF" 
                    />
                </div>

                <div className="space-y-2">
                    <Label>Senha da Conta</Label>
                    <Input 
                        value={password} 
                        onChange={(e) => setPassword(e.target.value)} 
                        placeholder="Senha da conta" 
                    />
                </div>

                <div className="space-y-2">
                    <Label>Valor da Renovação (R$)</Label>
                    <div className="relative">
                        <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">R$</span>
                        <Input 
                            value={amount} 
                            onChange={(e) => setAmount(e.target.value)} 
                            placeholder="0,00" 
                            className="pl-9"
                        />
                    </div>
                </div>

                <div className="space-y-2">
                    <Label>Período de Renovação</Label>
                    <Select value={period} onValueChange={setPeriod}>
                        <SelectTrigger>
                            <SelectValue placeholder="Selecione o período" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="1">1 Mês</SelectItem>
                            <SelectItem value="2">2 Meses</SelectItem>
                            <SelectItem value="3">3 Meses</SelectItem>
                            <SelectItem value="6">6 Meses</SelectItem>
                            <SelectItem value="12">1 Ano</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>
            <DialogFooter>
                <Button variant="ghost" onClick={onFinished}>Cancelar</Button>
                <Button onClick={handleRenewAction} className="gap-2">
                    <RotateCw className="h-4 w-4" />
                    Confirmar Renovação
                </Button>
            </DialogFooter>
        </div>
    );
}

function extractClientEmails(c: any): string {
  if (!c) return '';
  const emailParts: string[] = [];

  const processVal = (val: any) => {
    if (!val) return;
    if (typeof val === 'string') {
      emailParts.push(val.toLowerCase().trim());
    } else if (typeof val === 'object') {
      if (val.value && typeof val.value === 'string') {
        emailParts.push(val.value.toLowerCase().trim());
      } else {
        for (const k of Object.keys(val)) {
          if (typeof val[k] === 'string' && val[k].includes('@')) {
            emailParts.push(val[k].toLowerCase().trim());
          }
        }
      }
    }
  };

  if (Array.isArray(c.email)) {
    c.email.forEach(processVal);
  } else if (c.email) {
    processVal(c.email);
  }

  if (Array.isArray(c.emails)) {
    c.emails.forEach(processVal);
  } else if (c.emails) {
    processVal(c.emails);
  }

  return emailParts.join(' ');
}

function formatClientEmailDisplay(emailVal: any): string {
  if (!emailVal) return '-';
  if (typeof emailVal === 'string') return emailVal;
  if (Array.isArray(emailVal)) {
    const extracted = emailVal.map(item => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object' && item.value) return String(item.value);
      return '';
    }).filter(Boolean);
    return extracted.length > 0 ? extracted.join(', ') : '-';
  }
  if (typeof emailVal === 'object' && emailVal.value) {
    return String(emailVal.value);
  }
  return '-';
}

function matchesPhone(clientPhone: any, searchInput: any): boolean {
  const phoneStr = String(clientPhone || '');
  const searchStr = String(searchInput || '');
  if (!phoneStr || !searchStr) return false;
  
  // Se a busca contiver letras ou '@', trata-se de busca de nome ou e-mail, não telefone
  if (/[a-zA-Z@]/.test(searchStr)) return false;

  const rawSearchLower = searchStr.trim().toLowerCase();
  if (!rawSearchLower) return false;

  if (phoneStr.toLowerCase().includes(rawSearchLower)) return true;

  const searchDigits = searchStr.replace(/\D/g, '');
  if (searchDigits.length < 3) return false; // Exige pelo menos 3 dígitos para evitar falso positivo

  const phoneDigits = phoneStr.replace(/\D/g, '');
  if (!phoneDigits) return false;

  if (phoneDigits.includes(searchDigits)) return true;

  const getPhoneVariants = (digits: string): string[] => {
    const variants = new Set<string>([digits]);
    
    let local = digits;
    if (digits.startsWith('55') && digits.length >= 12) {
      local = digits.slice(2);
      variants.add(local);
    }
    
    if (local.length === 11 && local[2] === '9') {
      const without9 = local.slice(0, 2) + local.slice(3);
      variants.add(without9);
      variants.add('55' + without9);
    } else if (local.length === 10) {
      const with9 = local.slice(0, 2) + '9' + local.slice(2);
      variants.add(with9);
      variants.add('55' + with9);
    }

    return Array.from(variants);
  };

  const clientVariants = getPhoneVariants(phoneDigits);
  const searchVariants = getPhoneVariants(searchDigits);

  for (const cV of clientVariants) {
    for (const sV of searchVariants) {
      if (cV.includes(sV)) {
        return true;
      }
    }
  }

  return false;
}

function SendRenewalMessageDialog({
  client,
  allClients,
  onFinished,
}: {
  client: Client;
  allClients: Client[];
  onFinished: () => void;
}) {
  const { effectiveUserId } = useFirebase();
  const { toast } = useToast();
  const [isSending, setIsSending] = useState(false);

  // Busca todas as assinaturas associadas a este cliente / telefone
  const relatedClients = useMemo(() => {
    if (!client) return [];
    const clientPhone = String(client.phone || '').trim();
    if (!clientPhone) return [client];

    const matched = (allClients || []).filter(c => {
      if (!c) return false;
      if (c.id === client.id) return true;
      return matchesPhone(c.phone || '', clientPhone);
    });

    return matched.length > 0 ? matched : [client];
  }, [client, allClients]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    relatedClients.map(c => c.id)
  );

  const toggleSelectAll = () => {
    if (selectedIds.length === relatedClients.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(relatedClients.map(c => c.id));
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const totalAmount = useMemo(() => {
    return relatedClients
      .filter(c => selectedIds.includes(c.id))
      .reduce((sum, c) => {
        const val = parseFloat(String(c.amountPaid ?? '0').replace(',', '.')) || 0;
        return sum + val;
      }, 0);
  }, [relatedClients, selectedIds]);

  const handleSendRenewal = async () => {
    if (!effectiveUserId) return;
    if (selectedIds.length === 0) {
      toast({
        variant: "destructive",
        title: "Nenhuma assinatura selecionada",
        description: "Selecione pelo menos uma assinatura para enviar a renovação.",
      });
      return;
    }

    setIsSending(true);
    try {
      const response = await fetch('/api/renewal/dispatch-single', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: effectiveUserId,
          clientIds: selectedIds,
          originUrl: window.location.origin,
          force: true,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Falha ao enviar mensagem de renovação.');
      }

      toast({
        title: "Cobrança Enviada com Sucesso!",
        description: `Mensagem de renovação PIX disparada para ${client.name} (${client.phone}).`,
      });
      onFinished();
    } catch (error: any) {
      console.error("Erro ao enviar renovação:", error);
      toast({
        variant: "destructive",
        title: "Erro ao Enviar",
        description: error.message || "Não foi possível enviar a mensagem de renovação.",
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Send className="h-5 w-5 text-emerald-600" />
          Cobrança de Renovação (PIX)
        </DialogTitle>
        <DialogDescription>
          Selecione as assinaturas de <strong>{client.name}</strong> ({client.phone}) que serão cobradas.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-3">
        <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
          <span>{relatedClients.length} assinatura(s) vinculada(s)</span>
          <button
            type="button"
            onClick={toggleSelectAll}
            className="text-xs text-primary hover:underline font-medium"
          >
            {selectedIds.length === relatedClients.length ? 'Desmarcar Todas' : 'Selecionar Todas'}
          </button>
        </div>

        <div className="border rounded-md divide-y max-h-[260px] overflow-y-auto">
          {relatedClients.map((c) => {
            const isChecked = selectedIds.includes(c.id);
            const formattedDueDate = safeFormatDate(c.dueDate, 'dd/MM/yyyy');
            const price = parseFloat(String(c.amountPaid ?? '0').replace(',', '.')) || 0;

            return (
              <div
                key={c.id}
                onClick={() => toggleSelect(c.id)}
                className={cn(
                  "flex items-center justify-between p-3 cursor-pointer hover:bg-muted/50 transition-colors",
                  isChecked && "bg-emerald-50/40 dark:bg-emerald-950/20"
                )}
              >
                <div className="flex items-center gap-3">
                  <Checkbox
                    checked={isChecked}
                    onCheckedChange={() => toggleSelect(c.id)}
                    onClick={(e) => e.stopPropagation()}
                  />
                  <div>
                    <div className="font-medium text-sm text-foreground">
                      {c.subscription || 'Assinatura'}
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-2">
                      <span>Vence: <strong className="text-foreground">{formattedDueDate}</strong></span>
                      <span>•</span>
                      <span>Login: {formatClientEmailDisplay(c.email ?? (c as any).emails)}</span>
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                    R$ {price > 0 ? price.toFixed(2).replace('.', ',') : (c.amountPaid || '0,00')}
                  </div>
                  <Badge variant={c.status === 'Ativo' ? 'outline' : 'destructive'} className="text-[10px] h-4 px-1">
                    {c.status || 'Ativo'}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>

        <div className="bg-muted/60 p-3 rounded-lg flex items-center justify-between">
          <div className="text-xs text-muted-foreground">
            Total selecionado ({selectedIds.length} plano{selectedIds.length !== 1 ? 's' : ''}):
          </div>
          <div className="text-base font-bold text-emerald-700 dark:text-emerald-400">
            R$ {totalAmount.toFixed(2).replace('.', ',')}
          </div>
        </div>

        <div className="text-xs text-muted-foreground bg-emerald-50 dark:bg-emerald-950/30 p-2.5 rounded border border-emerald-200 dark:border-emerald-800 flex items-start gap-2">
          <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            Ao enviar, o cliente receberá no WhatsApp a mensagem oficial de cobrança com link seguro e botão interativo para pagamento PIX.
          </span>
        </div>
      </div>

      <DialogFooter className="gap-2 sm:gap-0">
        <Button variant="ghost" onClick={onFinished} disabled={isSending}>
          Cancelar
        </Button>
        <Button
          onClick={handleSendRenewal}
          disabled={selectedIds.length === 0 || isSending}
          className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white"
        >
          {isSending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Enviando Cobrança...
            </>
          ) : (
            <>
              <Send className="h-4 w-4" />
              Enviar Cobrança ({selectedIds.length})
            </>
          )}
        </Button>
      </DialogFooter>
    </div>
  );
}

export default function CustomersPage() {
  const { firestore, effectiveUserId, userProfile } = useFirebase();
  const { user } = useUser();
  const { toast } = useToast();
  const [dialogState, setDialogState] = useState<any>({ view: 'closed' });
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState<any>({ key: 'name', direction: 'ascending' });
  const [showOverdueOnly, setShowOverdueOnly] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  
  const settingsDocRef = useMemoFirebase(() => (effectiveUserId ? doc(firestore, 'users', effectiveUserId, 'settings', 'config') : null), [firestore, effectiveUserId]);
  const { data: settings } = useDoc<Settings>(settingsDocRef);

  const clientsQuery = useMemoFirebase(() => (effectiveUserId ? collection(firestore, 'users', effectiveUserId, 'clients') : null), [firestore, effectiveUserId]);
  const { data: clients, isLoading } = useCollection<Client>(clientsQuery);

  const requestSort = (key: string) => {
    let direction = 'ascending';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'ascending') {
      direction = 'descending';
    }
    setSortConfig({ key, direction });
  };

  const filteredClients = useMemo(() => {
    if (!clients) return [];
    const now = new Date();
    let items = clients.filter(c => {
        // Filter by overdue: check real dueDate instead of stored status
        if (showOverdueOnly) {
            const isOverdue = c.dueDate && c.dueDate.toDate() < now;
            if (!isOverdue) return false;
        }
        if (!searchTerm.trim()) return true;
        const search = searchTerm.trim().toLowerCase();
        const emailsStr = extractClientEmails(c);
        const nameStr = (c.name || '').toLowerCase();
        const subStr = (c.subscription || '').toLowerCase();
        const notesStr = (c.notes || '').toLowerCase();

        return nameStr.includes(search) || 
               matchesPhone(c.phone || '', searchTerm) || 
               emailsStr.includes(search) ||
               subStr.includes(search) ||
               notesStr.includes(search);
    });
    if (sortConfig) {
        items.sort((a: any, b: any) => {
            let aV = a[sortConfig.key];
            let bV = b[sortConfig.key];
            
            // Special handling for amountPaid: parse as float
            if (sortConfig.key === 'amountPaid') {
                aV = parseFloat((aV || '0').toString().replace(',', '.')) || 0;
                bV = parseFloat((bV || '0').toString().replace(',', '.')) || 0;
            } else {
                if (aV?.toMillis) aV = aV.toMillis();
                if (bV?.toMillis) bV = bV.toMillis();
            }
            
            if (aV === null || aV === undefined) return 1;
            if (bV === null || bV === undefined) return -1;

            if (aV < bV) return sortConfig.direction === 'ascending' ? -1 : 1;
            if (aV > bV) return sortConfig.direction === 'ascending' ? 1 : -1;
            return 0;
        });
    }
    return items;
  }, [clients, searchTerm, sortConfig, showOverdueOnly]);

  const handleToggleSupport = (client: Client) => {
    if (!effectiveUserId) return;
    const newSupportState = !client.needsSupport;
    const ref = doc(firestore, 'users', effectiveUserId, 'clients', client.id);
    setDocumentNonBlocking(ref, { needsSupport: newSupportState }, { merge: true });
    toast({ title: `Suporte ${newSupportState ? 'marcado' : 'desmarcado'}` });

    if (settings?.isSupportAutomationActive && settings.webhookToken) {
        const messageTemplate = newSupportState ? settings.supportStartedMessage : settings.supportFinishedMessage;
        if (messageTemplate) {
            let formattedMessage = messageTemplate
                .replace(/{cliente}/g, client.name)
                .replace(/{telefone}/g, client.phone)
                .replace(/{email}/g, Array.isArray(client.email) ? client.email.join(', ') : (client.email || 'N/A'))
                .replace(/{assinatura}/g, client.subscription || '')
                .replace(/{vencimento}/g, safeFormatDate(client.dueDate, 'dd/MM/yyyy', 'N/A'))
                .replace(/{valor}/g, client.amountPaid || '0,00')
                .replace(/{senha}/g, client.password || 'N/A')
                .replace(/{tela}/g, client.screen || 'N/A')
                .replace(/{pin_tela}/g, client.pinScreen || 'N/A')
                .replace(/{link}/g, client.accessLink || 'N/A')
                .replace(/{status}/g, client.status);

            fetch('/api/send-message', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: formattedMessage,
                    phoneNumber: client.phone,
                    token: settings.webhookToken,
                }),
            }).catch(e => console.error("Falha na automação de suporte:", e));
        }
    }
  };

  const handleSendMessage = async (message: string) => {
    if (!dialogState.client || !effectiveUserId) return;

    if (!settings?.webhookToken) {
        toast({
            variant: "destructive",
            title: "Token não configurado",
            description: "Por favor, configure seu token de webhook na página de Configurações.",
        });
        return;
    }

    setIsSendingMessage(true);

    try {
        const response = await fetch('/api/send-message', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message,
                phoneNumber: dialogState.client.phone,
                token: settings.webhookToken,
            }),
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Falha ao enviar mensagem.');
        }

        toast({
            title: "Mensagem Enviada!",
            description: `Sua mensagem foi enviada para ${dialogState.client.name}.`,
        });
        setDialogState({ view: 'closed' });

    } catch (error: any) {
        console.error("Failed to send message:", error);
        toast({
            variant: "destructive",
            title: "Erro ao Enviar",
            description: error.message || "Não foi possível enviar a mensagem.",
        });
    } finally {
        setIsSendingMessage(false);
    }
  };

  const handleManualWebhook = async (client: Client) => {
      if (!settings?.webhookToken) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Token do WhatsApp não configurado nas configurações.' });
          return;
      }
      
      try {
          const response = await fetch('/api/contact/add', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  name: client.name,
                  number: client.phone.replace(/\D/g, ''),
                  token: settings.webhookToken
              })
          });

          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.error || 'Falha ao adicionar contato na API');
          toast({ title: 'Contato Salvo!', description: `${client.name} adicionado à agenda do WhatsApp com sucesso.` });
      } catch (error: any) {
          console.error("Erro ao salvar contato:", error);
          toast({ variant: 'destructive', title: 'Erro ao salvar', description: error.message || 'Não foi possível adicionar o contato.' });
      }
  };

  const handleResendAccess = async (client: Client) => {
      if (!settings?.webhookToken) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Token de webhook não configurado.' });
          return;
      }

      const deliveryMethod = client.deliveryMethod || 'credentials';
      const subName = client.subscription || '';
      const messageTemplate = deliveryMethod === 'credentials'
          ? getCustomDeliveryMessage(settings.customDeliveryMessages, subName, settings.deliveryMessage)
          : getCustomDeliveryMessage(settings.customDeliveryLinkMessages, subName, settings.deliveryLinkMessage);

      if (!messageTemplate) {
          toast({ variant: 'destructive', title: 'Erro', description: 'Mensagem de entrega não configurada nas Configurações.' });
          return;
      }

      // Passa email e senha crus — a API /send-delivery decide se gera botões
      const rawEmail = Array.isArray(client.email) ? client.email.join(', ') : (client.email || '');
      const rawPassword = deliveryMethod === 'credentials' ? (client.password || '') : '';

      let formattedMessage = messageTemplate
          .replace(/{cliente}/g, client.name)
          .replace(/{telefone}/g, client.phone)
          .replace(/{email}/g, rawEmail || 'N/A')
          .replace(/{senha}/g, rawPassword || 'ACESSO VIA CODIGO')
          .replace(/{tela}/g, client.screen || 'N/A')
          .replace(/{pin_tela}/g, client.pinScreen || 'N/A')
          .replace(/{link}/g, client.accessLink || 'N/A')
          .replace(/{assinatura}/g, client.subscription || 'N/A')
          .replace(/{vencimento}/g, safeFormatDate(client.dueDate, 'dd/MM/yyyy', 'N/A'))
          .replace(/{valor}/g, client.amountPaid || '0,00')
          .replace(/{status}/g, client.status);

      try {
          const response = await fetch('/api/send-delivery', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  message: formattedMessage,
                  phoneNumber: client.phone,
                  token: settings.webhookToken,
                  email: rawEmail,
                  password: rawPassword,
              }),
          });

          if (!response.ok) throw new Error('Falha no envio');
          toast({ title: 'Acesso reenviado', description: 'Mensagem com dados de acesso foi enviada para o cliente.' });
      } catch (error) {
          toast({ variant: 'destructive', title: 'Erro ao enviar', description: 'Não foi possível reenviar o acesso.' });
      }
  };

  const handleExport = () => {
    if (!clients || clients.length === 0) {
        toast({ variant: 'destructive', title: 'Nenhum dado', description: 'Não há clientes para exportar.' });
        return;
    }

    const timestamp = format(new Date(), 'dd-MM-yyyy');

    // 1. Export JSON (Full DB Backup)
    const jsonStr = JSON.stringify(clients, null, 2);
    const jsonBlob = new Blob([jsonStr], { type: 'application/json' });
    const jsonUrl = URL.createObjectURL(jsonBlob);
    const jsonLink = document.createElement('a');
    jsonLink.href = jsonUrl;
    jsonLink.download = `backup_clientes_${timestamp}.json`;
    jsonLink.click();
    URL.revokeObjectURL(jsonUrl);

    // 2. Export TXT (Formatted List)
    // Format: NomeCliente - NumeroClientes - Emaildaconta - Plano - VENCIMENTO
    const txtLines = clients.map(c => {
        const name = c.name || 'Sem Nome';
        const phone = c.phone || 'Sem Telefone';
        const email = Array.isArray(c.email) ? c.email.join(', ') : (c.email || 'Sem Email');
        const plan = c.subscription || 'Sem Plano';
        const dueDate = safeFormatDate(c.dueDate, 'dd/MM/yyyy', 'Sem Vencimento');
        
        return `${name} - ${phone} - ${email} - ${plan} - ${dueDate}`;
    });

    const txtContent = txtLines.join('\n');
    const txtBlob = new Blob([txtContent], { type: 'text/plain' });
    const txtUrl = URL.createObjectURL(txtBlob);
    const txtLink = document.createElement('a');
    txtLink.href = txtUrl;
    txtLink.download = `lista_clientes_${timestamp}.txt`;
    
    // Pequeno delay para garantir que o navegador não bloqueie múltiplos downloads
    setTimeout(() => {
        txtLink.click();
        URL.revokeObjectURL(txtUrl);
    }, 100);

    toast({ 
        title: 'Exportação concluída!', 
        description: 'Foram gerados arquivos JSON (Backup) e TXT (Lista formatada).' 
    });
  };

  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !effectiveUserId) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const content = e.target?.result as string;
            const importedClients = JSON.parse(content);

            if (!Array.isArray(importedClients)) {
                throw new Error("O arquivo deve conter uma lista de clientes.");
            }

            let count = 0;
            for (const c of importedClients) {
                if (!c.name || !c.phone) continue;

                const { id, ...clientData } = c; // remove old ID
                
                // Handle dates - if exported as JSON they come back as strings or plain objects
                if (clientData.dueDate) {
                    if (typeof clientData.dueDate === 'string') {
                        clientData.dueDate = Timestamp.fromDate(new Date(clientData.dueDate));
                    } else if (clientData.dueDate.seconds) {
                        clientData.dueDate = new Timestamp(clientData.dueDate.seconds, clientData.dueDate.nanoseconds || 0);
                    }
                }

                const finalData = {
                    ...clientData,
                    userId: effectiveUserId,
                    agentId: user?.uid,
                    agentName: userProfile ? `${userProfile.firstName} ${userProfile.lastName}` : 'Sistema',
                    createdAt: serverTimestamp(),
                };

                addDocumentNonBlocking(collection(firestore, 'users', effectiveUserId, 'clients'), finalData);
                count++;
            }

            toast({ title: 'Importação concluída!', description: `${count} clientes foram adicionados.` });
        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: 'Erro na importação', description: error.message });
        } finally {
            event.target.value = ''; // reset input
        }
    };
    reader.readAsText(file);
  };

  return (
    <TooltipProvider>
      <div className="flex flex-col h-full">
      <PageHeader title="Todos os Clientes">
        <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input placeholder="Pesquisar por nome, tel ou e-mail..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-8 md:w-[240px]" /></div>
        <div className="flex items-center gap-2">
            <Button
                variant={showOverdueOnly ? 'destructive' : 'outline'}
                size="sm"
                onClick={() => setShowOverdueOnly(v => !v)}
                className="gap-1"
            >
                <CalendarDays className="h-4 w-4" />
                {showOverdueOnly ? 'Vencidos ✓' : 'Vencidos'}
            </Button>
            <Button variant="outline" size="sm" onClick={handleExport} className="gap-1 hidden md:flex">
                <Download className="h-4 w-4" /> Exportar
            </Button>
            <Label htmlFor="import-clients" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), "cursor-pointer gap-1 hidden md:flex")}>
                <Upload className="h-4 w-4" /> Importar
                <input 
                    id="import-clients"
                    type="file" 
                    accept=".json" 
                    className="hidden" 
                    onChange={handleImport}
                />
            </Label>
            <Button size="sm" onClick={() => setDialogState({ view: 'add' })}><PlusCircle className="h-4 w-4 mr-1" />Adicionar</Button>
        </div>
      </PageHeader>
      <main className="flex-1 overflow-auto p-4 md:p-6">
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="cursor-pointer hover:text-foreground transition-colors" onClick={() => requestSort('name')}>
                    <div className="flex items-center gap-1">
                        Nome {sortConfig?.key === 'name' && (sortConfig.direction === 'ascending' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </div>
                </TableHead>
                <TableHead>Email/CPF</TableHead>
                <TableHead className="cursor-pointer hover:text-foreground transition-colors" onClick={() => requestSort('subscription')}>
                    <div className="flex items-center gap-1">
                        Plano {sortConfig?.key === 'subscription' && (sortConfig.direction === 'ascending' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </div>
                </TableHead>
                <TableHead className="cursor-pointer hover:text-foreground transition-colors" onClick={() => requestSort('status')}>
                    <div className="flex items-center gap-1">
                        Status {sortConfig?.key === 'status' && (sortConfig.direction === 'ascending' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </div>
                </TableHead>
                <TableHead className="cursor-pointer hover:text-foreground transition-colors" onClick={() => requestSort('dueDate')}>
                    <div className="flex items-center gap-1">
                        Vencimento {sortConfig?.key === 'dueDate' && (sortConfig.direction === 'ascending' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </div>
                </TableHead>
                <TableHead className="cursor-pointer hover:text-foreground transition-colors" onClick={() => requestSort('amountPaid')}>
                    <div className="flex items-center gap-1">
                        Valor Pago {sortConfig?.key === 'amountPaid' && (sortConfig.direction === 'ascending' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </div>
                </TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={6} className="text-center">Carregando...</TableCell></TableRow>
              ) : filteredClients.map((client) => {
                  const now = new Date();
                  const dueDateObj = parseSafeDate(client.dueDate);
                  const isActuallyOverdue = client.status === 'Ativo' && dueDateObj && dueDateObj <= now;
                  const displayStatus = isActuallyOverdue ? 'Vencido' : client.status;
                  
                  return (
                <TableRow key={client.id} className={cn(client.needsSupport && "bg-primary/5")}>
                    <TableCell><div className='flex items-center gap-2'>{client.needsSupport && <LifeBuoy className="h-4 w-4 text-primary" />}{client.name}</div></TableCell>
                    <TableCell><div className="text-xs text-muted-foreground max-w-[180px] truncate">{formatClientEmailDisplay(client.email)}</div></TableCell>
                    <TableCell><Badge variant="outline" className="font-normal">{client.subscription || '-'}</Badge></TableCell>
                    <TableCell><Badge variant={displayStatus === 'Ativo' ? 'default' : 'destructive'} className={cn(displayStatus === 'Ativo' && 'bg-green-500/20 text-green-700')}>{displayStatus}</Badge></TableCell>
                    <TableCell>{safeFormatDate(client.dueDate, 'dd/MM/yyyy')}</TableCell>
                    <TableCell>
                        {client.amountPaid ? (
                            <span className="font-medium text-green-700">R$ {client.amountPaid}</span>
                        ) : '-'}
                    </TableCell>
                    <TableCell className="text-right space-x-1 whitespace-nowrap">
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="outline" size="icon" className="h-8 w-8 text-pink-600 border-pink-200 hover:bg-pink-50" onClick={() => handleManualWebhook(client)}>
                                    <Webhook className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>Enviar Webhook (n8n)</TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="outline" size="icon" className="h-8 w-8 text-amber-600 border-amber-200 hover:bg-amber-50" onClick={() => handleResendAccess(client)}>
                                    <Key className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>Reenviar Acesso</TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="outline" size="icon" className="h-8 w-8 text-indigo-600 border-indigo-200 hover:bg-indigo-50" onClick={() => setDialogState({ view: 'add', client: { name: client.name, phone: client.phone, telegramUser: client.telegramUser } })}>
                                    <ShoppingCart className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>Nova Compra (Mesmo Cliente)</TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="outline" size="icon" className="h-8 w-8 text-emerald-600 border-emerald-200 hover:bg-emerald-50" onClick={() => setDialogState({ view: 'send_renewal', client })}>
                                    <Send className="h-4 w-4 text-emerald-600" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>Cobrar / Enviar Renovação (PIX)</TooltipContent>
                        </Tooltip>

                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button variant="outline" size="icon" className="h-8 w-8 text-blue-600 border-blue-200 hover:bg-blue-50" onClick={() => setDialogState({ view: 'message', client })}>
                                    <MessageSquare className="h-4 w-4" />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent>Enviar Mensagem Direta</TooltipContent>
                        </Tooltip>
                        <Button variant="outline" size="sm" onClick={() => setDialogState({ view: 'renew', client })} className="gap-1 border-green-200 text-green-700 hover:bg-green-50">
                            <RotateCw className="h-3 w-3" />
                            Renovar
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setDialogState({ view: 'edit', client })}>Editar</Button>
                        <Button variant="ghost" size="icon" onClick={() => handleToggleSupport(client)}><LifeBuoy className={cn("h-4 w-4", client.needsSupport && "text-primary fill-primary/20")} /></Button>
                        <AlertDialog>
                            <AlertDialogTrigger asChild><Button variant="ghost" size="icon" className="text-destructive"><Trash2 className="h-4 w-4" /></Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Excluir Cliente?</AlertDialogTitle></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Não</AlertDialogCancel><AlertDialogAction onClick={() => deleteDocumentNonBlocking(doc(firestore, 'users', effectiveUserId!, 'clients', client.id))}>Sim</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
                    </TableCell>
                </TableRow>
              )})}

            </TableBody>
          </Table>
        </Card>
      </main>
      <Dialog open={dialogState.view !== 'closed'} onOpenChange={(o) => !o && setDialogState({ view: 'closed' })}>
        <DialogContent className="sm:max-w-lg">
            {dialogState.view !== 'send_renewal' && (
                <DialogHeader>
                    <DialogTitle>
                        {dialogState.view === 'add' && 'Novo Cliente'}
                        {dialogState.view === 'edit' && 'Editar Cliente'}
                        {dialogState.view === 'renew' && `Renovar: ${dialogState.client?.name || 'Cliente'}`}
                        {dialogState.view === 'message' && 'Iniciar Conversa'}
                    </DialogTitle>
                </DialogHeader>
            )}
            {dialogState.view === 'send_renewal' && dialogState.client && (
                <SendRenewalMessageDialog
                    client={dialogState.client}
                    allClients={clients || []}
                    onFinished={() => setDialogState({ view: 'closed' })}
                />
            )}
            {dialogState.view === 'renew' && dialogState.client && (
                <RenewDialog client={dialogState.client} onFinished={() => setDialogState({ view: 'closed' })} />
            )}
            {(dialogState.view === 'add' || dialogState.view === 'edit') && (
                <ClientForm initialData={dialogState.client} onFinished={() => setDialogState({ view: 'closed' })} />
            )}
            {dialogState.view === 'message' && dialogState.client && (
                <SendMessageDialog 
                    client={dialogState.client} 
                    onSend={handleSendMessage} 
                    onCancel={() => setDialogState({ view: 'closed' })} 
                    isSending={isSendingMessage} 
                />
            )}
        </DialogContent>
      </Dialog>
    </div>
    </TooltipProvider>
  );
}
