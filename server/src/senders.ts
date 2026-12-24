/** Sending sign-in codes. Replace these two functions to use another provider. */
import { createTransport } from 'nodemailer';
import type { Config } from './config.ts';

const TEXTS: Record<string, { subject: string; body: string }> = {
  en: { subject: '{code} is your JustTell code', body: 'Enter this code in the app to sign in. It works for 10 minutes.\n\nIf you didn’t ask for it, you can ignore this message. Never share the code with anyone.' },
  zh: { subject: '{code} 是你的 JustTell 验证码', body: '请在应用中输入此验证码登录，10 分钟内有效。\n\n如果不是你本人操作，请忽略此消息。不要把验证码告诉任何人。' },
  hi: { subject: '{code} आपका JustTell कोड है', body: 'साइन इन करने के लिए ऐप में यह कोड डालें। यह 10 मिनट तक चलेगा।\n\nअगर आपने इसे नहीं मँगाया, तो इस संदेश को अनदेखा करें। यह कोड किसी को न बताएँ।' },
  es: { subject: '{code} es tu código de JustTell', body: 'Escribe este código en la app para entrar. Sirve durante 10 minutos.\n\nSi no lo pediste, ignora este mensaje. No compartas el código con nadie.' },
  ar: { subject: '{code} هو رمز JustTell الخاص بك', body: 'أدخل هذا الرمز في التطبيق لتسجيل الدخول. الرمز صالح لمدة 10 دقائق.\n\nإذا لم تطلبه فتجاهل هذه الرسالة. لا تشارك الرمز مع أي شخص.' },
  fr: { subject: '{code} est votre code JustTell', body: 'Saisissez ce code dans l’application pour vous connecter. Il est valable 10 minutes.\n\nSi vous ne l’avez pas demandé, ignorez ce message. Ne partagez jamais ce code.' },
  bn: { subject: '{code} আপনার JustTell কোড', body: 'সাইন ইন করতে অ্যাপে এই কোডটি লিখুন। এটি ১০ মিনিট কাজ করবে।\n\nআপনি না চেয়ে থাকলে এই বার্তা উপেক্ষা করুন। কোডটি কাউকে বলবেন না।' },
  pt: { subject: '{code} é o seu código do JustTell', body: 'Digite este código no app para entrar. Ele vale por 10 minutos.\n\nSe você não pediu, ignore esta mensagem. Não compartilhe o código com ninguém.' },
  ru: { subject: '{code} — ваш код JustTell', body: 'Введите этот код в приложении, чтобы войти. Он действует 10 минут.\n\nЕсли вы его не запрашивали, не обращайте внимания на это сообщение. Никому не сообщайте код.' },
  ur: { subject: '{code} آپ کا JustTell کوڈ ہے', body: 'سائن اِن کرنے کے لیے ایپ میں یہ کوڈ لکھیں۔ یہ 10 منٹ تک کام کرے گا۔\n\nاگر آپ نے یہ نہیں منگوایا تو اس پیغام کو نظر انداز کریں۔ یہ کوڈ کسی کو نہ بتائیں۔' },
  id: { subject: '{code} adalah kode JustTell Anda', body: 'Masukkan kode ini di aplikasi untuk masuk. Berlaku 10 menit.\n\nJika Anda tidak memintanya, abaikan pesan ini. Jangan bagikan kode ini kepada siapa pun.' },
  de: { subject: '{code} ist dein JustTell-Code', body: 'Gib diesen Code in der App ein, um dich anzumelden. Er gilt 10 Minuten.\n\nWenn du ihn nicht angefordert hast, ignoriere diese Nachricht. Gib den Code niemandem weiter.' },
};

export interface Senders { email: Send | null; phone: Send | null }
export type Send = (to: string, code: string, language: string) => Promise<void>;

export function createSenders(config: Config, fetcher: typeof fetch = fetch): Senders {
  if (config.devCodes) {
    const print: Send = async (to, code) => { console.log(`\n  Sign-in code for ${to}: ${code}\n`); };
    return { email: print, phone: print };
  }
  let email: Send | null = null; let phone: Send | null = null;
  if (config.smtpUrl) {
    const mail = createTransport(config.smtpUrl);
    email = async (to, code, language) => {
      const { subject, body } = TEXTS[language] || TEXTS.en!;
      const rtl = language === 'ar' || language === 'ur';
      const paragraphs = body.split('\n\n').map((p) => `<p style="margin:16px 0 0;color:#45454f;font-size:15px;line-height:1.5">${p}</p>`).join('');
      await mail.sendMail({
        from: config.mailFrom, to, subject: subject.replace('{code}', code), text: `${code}\n\n${body}`,
        html: `<div dir="${rtl ? 'rtl' : 'ltr'}" style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;max-width:440px;margin:0 auto;padding:24px"><p style="margin:0;font-size:32px;font-weight:600;letter-spacing:6px;color:#17171c" dir="ltr">${code}</p>${paragraphs}</div>`,
      });
    };
  }
  if (config.twilio) {
    const { accountSid, authToken, from } = config.twilio;
    phone = async (to, code, language) => {
      const body = (TEXTS[language] || TEXTS.en!).subject.replace('{code}', code);
      const res = await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: to, [from.startsWith('MG') ? 'MessagingServiceSid' : 'From']: from, Body: body }),
      });
      if (!res.ok) throw new Error(`Twilio answered ${res.status}`);
    };
  }
  return { email, phone };
}
